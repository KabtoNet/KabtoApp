// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

interface ISeal {
    function makers(bytes32 maker) external view returns (uint64 first, uint64 retired, uint64 since, uint64 seals, bytes32 next);
}

/// @title Kabto Market
/// @notice Licences for skills: instructions for an AI, written by people. Everybody can read a skill before paying, because nobody
/// should give an AI instructions that they cannot see. What is sold is the licence to use it at work.
///
/// An offer needs a post-quantum signature of the maker, ML-DSA-65 (FIPS 204), which X Layer checks. It covers the text, the
/// price, the coin and the address that is paid, so nobody can sell the work of a maker under another price or to another wallet.
/// When a maker ends a stolen key in Kabto Seal, with the second key that rests on hashes alone, all offers of it stop at once.
///
/// The money never stays here: in one transaction 95% goes to the maker and 5% to Kabto. No owner, no upgrade, no pause.
/// A licence is a token that cannot be moved or sold (ERC-5192).
contract KabtoMarket {
    address private constant ML_DSA_65 = 0x786C617965720000000000000000000000000100;
    ISeal public constant SEAL = ISeal(0x2f9D654C82d59C041d2d51049933100b12747b1C);
    address public constant KABTO = 0x02E87cB5aF4082696F67D7b41CB24d97Cd6A8595;
    uint256 public constant KABTO_PERCENT = 5;
    uint256 public constant MOST_TEXT = 24_000; // bytes: a text is kept as the code of an address, where 24,576 fit

    string public constant name = "Kabto Licence";
    string public constant symbol = "KLICENCE";

    struct Offer {
        bytes32 maker;
        bytes32 file; // the SHA-256 of the text
        address text; // the text itself: the code at this address, after one zero byte
        address payTo;
        address token; // zero: OKB
        uint256 price; // zero: a licence for nothing
        uint64 time;
        uint64 sold;
        bool closed;
    }

    struct Licence {
        uint256 offer;
        address owner;
        uint64 time;
    }

    Offer[] private _offers; // the first one is number 1
    Licence[] private _licences; // and so here
    mapping(bytes32 message => bool) public used;
    mapping(address owner => mapping(uint256 offer => uint256 licence)) public licenceOf;
    mapping(address owner => uint256) public balanceOf;

    event Offered(uint256 indexed offer, bytes32 indexed maker, bytes32 indexed file, address by);
    event Closed(uint256 indexed offer);
    event Sold(uint256 indexed offer, uint256 indexed licence, address indexed owner, address token, uint256 price);
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Locked(uint256 tokenId);

    error BadLength();
    error BadSignature();
    error NoAnswer(); // the chain could not check: this says nothing about the signature
    error AlreadyOffered();
    error MakerRetired();
    error BadAddress();
    error NoOffer();
    error OfferClosed();
    error NotYours();
    error AlreadyLicensed();
    error WrongPrice();
    error NotPaid();
    error CannotMove();

    /// @notice What a maker signs. It names this chain and this contract, so it is good nowhere else. number: any, so that the same
    /// text can be offered again at the same price after an offer was closed.
    function offerMessage(bytes32 maker, bytes32 file, address payTo, address token, uint256 price, uint64 number) public view returns (bytes32) {
        return sha256(abi.encodePacked("Kabto Market v1 offer\n", block.chainid, address(this), maker, file, payTo, token, price, number));
    }

    /// @notice Puts a text and its price here. Anyone may bring it: what counts is the signature, not who pays for the transaction.
    function offer(bytes calldata text, address payTo, address token, uint256 price, uint64 number, bytes calldata key, bytes32 backup, bytes calldata signature) external returns (uint256 id) {
        if (key.length != 1952 || signature.length != 3309 || text.length == 0 || text.length > MOST_TEXT) revert BadLength();
        if (payTo == address(0) || payTo == address(this)) revert BadAddress();
        Offer memory o;
        o.maker = sha256(abi.encodePacked("Kabto Seal v1 maker\n", sha256(key), backup));
        o.file = sha256(text);
        (o.payTo, o.token, o.price, o.time) = (payTo, token, price, uint64(block.timestamp));
        {
            bytes32 message = offerMessage(o.maker, o.file, payTo, token, price, number);
            if (used[message]) revert AlreadyOffered();
            if (retired(o.maker)) revert MakerRetired();
            if (!_yes(abi.encodePacked(key, signature, message))) revert BadSignature();
            used[message] = true;
        }
        o.text = _keep(text);
        _offers.push(o);
        id = _offers.length;
        emit Offered(id, o.maker, o.file, msg.sender);
    }

    /// @notice Ends an offer. Only the address that is paid can do it. Licences that were sold stay good.
    function close(uint256 id) external {
        Offer storage o = _offer(id);
        if (msg.sender != o.payTo) revert NotYours();
        if (o.closed) revert OfferClosed();
        o.closed = true;
        emit Closed(id);
    }

    /// @notice Buys a licence for the sender. price and token are said again, so that nobody pays something else than what they saw.
    function buy(uint256 id, address token, uint256 price) external payable returns (uint256 number) {
        Offer storage o = _offer(id);
        if (o.closed) revert OfferClosed();
        if (retired(o.maker)) revert MakerRetired();
        if (token != o.token || price != o.price || msg.value != (token == address(0) ? price : 0)) revert WrongPrice();
        if (licenceOf[msg.sender][id] != 0) revert AlreadyLicensed();

        _licences.push(Licence(id, msg.sender, uint64(block.timestamp)));
        number = _licences.length;
        licenceOf[msg.sender][id] = number;
        balanceOf[msg.sender] += 1;
        o.sold += 1;
        emit Transfer(address(0), msg.sender, number);
        emit Locked(number);
        emit Sold(id, number, msg.sender, token, price);

        // Last, after everything is written down: a receiver that calls back finds the licence already there.
        uint256 ours = price * KABTO_PERCENT / 100;
        _pay(token, o.payTo, price - ours);
        _pay(token, KABTO, ours);
    }

    /* ---------- reading ---------- */

    function offers() external view returns (uint256) { return _offers.length; }
    function licences() external view returns (uint256) { return _licences.length; }

    /// @notice One offer, and whether it can be bought now.
    function look(uint256 id) external view returns (Offer memory o, bool open) {
        o = _offer(id);
        open = !o.closed && !retired(o.maker);
    }

    function textOf(uint256 id) external view returns (string memory text) {
        address at = _offer(id).text;
        uint256 size = at.code.length - 1;
        bytes memory b = new bytes(size);
        assembly { extcodecopy(at, add(b, 32), 1, size) }
        text = string(b);
    }

    function licence(uint256 id) external view returns (Licence memory) {
        if (id == 0 || id > _licences.length) revert NoOffer();
        return _licences[id - 1];
    }

    /// @notice Has this maker ended its key in Kabto Seal?
    function retired(bytes32 maker) public view returns (bool) {
        (, uint64 end,,,) = SEAL.makers(maker);
        return end != 0;
    }

    /* ---------- a licence as a token that stays where it is (ERC-721, ERC-5192) ---------- */

    function ownerOf(uint256 id) public view returns (address) {
        if (id == 0 || id > _licences.length) revert NoOffer();
        return _licences[id - 1].owner;
    }
    function locked(uint256 id) external view returns (bool) { ownerOf(id); return true; }
    function getApproved(uint256 id) external view returns (address) { ownerOf(id); return address(0); }
    function isApprovedForAll(address, address) external pure returns (bool) { return false; }
    function approve(address, uint256) external pure { revert CannotMove(); }
    function setApprovalForAll(address, bool) external pure { revert CannotMove(); }
    function transferFrom(address, address, uint256) external pure { revert CannotMove(); }
    function safeTransferFrom(address, address, uint256) external pure { revert CannotMove(); }
    function safeTransferFrom(address, address, uint256, bytes calldata) external pure { revert CannotMove(); }
    function supportsInterface(bytes4 i) external pure returns (bool) {
        return i == 0x01ffc9a7 || i == 0x80ac58cd || i == 0x5b5e139f || i == 0xb45a3c0e;
    }

    /// @notice Only numbers that this contract made itself: no words of a stranger.
    function tokenURI(uint256 id) external view returns (string memory) {
        ownerOf(id);
        Licence storage l = _licences[id - 1];
        return string.concat('data:application/json,{"name":"Kabto Licence ', _number(id), '","description":"A licence for skill ', _number(l.offer), ' of Kabto Market. It cannot be moved.","external_url":"https://www.kabto.cloud/app/market"}');
    }

    /* ---------- inside ---------- */

    function _offer(uint256 id) private view returns (Offer storage) {
        if (id == 0 || id > _offers.length) revert NoOffer();
        return _offers[id - 1];
    }

    /// The text becomes the code of a new address. The zero byte in front is STOP: nobody can run it.
    function _keep(bytes calldata text) private returns (address at) {
        bytes memory code = abi.encodePacked(hex"61", uint16(text.length + 1), hex"80600a3d393df300", text);
        assembly { at := create(0, add(code, 32), mload(code)) }
        if (at == address(0)) revert BadLength();
    }

    function _pay(address token, address to, uint256 amount) private {
        if (amount == 0) return;
        if (token == address(0)) {
            (bool sent,) = to.call{value: amount}("");
            if (!sent) revert NotPaid();
            return;
        }
        if (token.code.length == 0) revert NotPaid();
        (bool ok, bytes memory out) = token.call(abi.encodeWithSelector(0x23b872dd, msg.sender, to, amount)); // transferFrom
        if (!ok || (out.length != 0 && (out.length < 32 || abi.decode(out, (uint256)) != 1))) revert NotPaid();
    }

    function _number(uint256 n) private pure returns (string memory) {
        if (n == 0) return "0";
        uint256 size;
        for (uint256 m = n; m != 0; m /= 10) size++;
        bytes memory b = new bytes(size);
        for (; n != 0; n /= 10) b[--size] = bytes1(uint8(48 + n % 10));
        return string(b);
    }

    /// A full word is an answer: 1 is yes, all else is no. Anything shorter, or an error, is no answer.
    function _yes(bytes memory input) private view returns (bool) {
        (bool ok, bytes memory out) = ML_DSA_65.staticcall(input);
        if (!ok || out.length != 32) revert NoAnswer();
        return abi.decode(out, (uint256)) == 1;
    }
}
