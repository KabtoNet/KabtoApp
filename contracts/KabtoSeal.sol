// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @title Kabto Seal
/// @notice Who made this file, and since when? A maker signs the SHA-256 of a file with keys that a quantum computer is not
/// expected to break. X Layer checks the signature and keeps the time. The file itself never comes here.
///
/// A maker is two keys. ML-DSA-65 (FIPS 204) signs every day. SLH-DSA-SHA2-128s (FIPS 205) can do one thing: retire the maker
/// and name the next one. The second rests on hashes alone, so it still works if the mathematics of the first is broken.
///
/// No owner, no upgrade, no fee, no money: nothing here can be paid, paused or taken.
contract KabtoSeal {
    address private constant ML_DSA_65 = 0x786C617965720000000000000000000000000100;
    address private constant SLH_DSA_SHA2_128S = 0x786C617965720000000000000000000000000101;

    struct Seal {
        uint64 time;
        uint64 number; // the block, to find the event
    }

    struct Maker {
        uint64 first;
        uint64 retired;
        uint64 since; // what the maker says at the end: do not trust records from this time on. 0: nothing was stolen
        uint64 seals;
        bytes32 next;
    }

    /// A note is the SHA-256 of what the maker says about a file: its name, its kind, what it was made with. A maker can seal
    /// a file again with a better note. Both stay, so a stranger who brings the older one takes nothing away.
    mapping(bytes32 maker => mapping(bytes32 file => mapping(bytes32 note => Seal))) public seals;
    mapping(bytes32 maker => Maker) public makers;

    event Sealed(bytes32 indexed maker, bytes32 indexed file, bytes32 indexed note, address by);
    event Retired(bytes32 indexed maker, bytes32 indexed next, uint64 since, address by);

    error BadLength();
    error BadSignature();
    error AlreadySealed();
    error MakerRetired();
    error BadNext();
    error BadSince();
    error NoAnswer(); // the chain could not check: this says nothing about the signature

    /// @notice The name of a maker: a hash of both keys, so that neither can be exchanged alone.
    function makerOf(bytes32 keyHash, bytes32 backup) public pure returns (bytes32) {
        return sha256(abi.encodePacked("Kabto Seal v1 maker\n", keyHash, backup));
    }

    /// @notice What the first key signs. It holds no chain and no address, so a seal is good everywhere, also without this contract.
    function sealMessage(bytes32 maker, bytes32 file, bytes32 note) public pure returns (bytes32) {
        return sha256(abi.encodePacked("Kabto Seal v1 seal\n", maker, file, note));
    }

    /// @notice What the second key signs. This one is for this contract on this chain only.
    function retireMessage(bytes32 maker, bytes32 next, uint64 since) public view returns (bytes32) {
        return sha256(abi.encodePacked("Kabto Seal v1 retire\n", block.chainid, address(this), maker, next, since));
    }

    /// @notice Is this signature good? Free to ask: nothing is written. It does not say whether the maker has ended: see look.
    function check(bytes32 file, bytes32 note, bytes calldata key, bytes32 backup, bytes calldata signature) public view returns (bool) {
        if (key.length != 1952 || signature.length != 3309) return false;
        bytes32 message = sealMessage(makerOf(sha256(key), backup), file, note);
        return _yes(ML_DSA_65, abi.encodePacked(key, signature, message));
    }

    /// @notice Keeps the time of a seal. Anyone may bring it: what counts is the signature, not who pays for the transaction.
    function record(bytes32 file, bytes32 note, bytes calldata key, bytes32 backup, bytes calldata signature) external returns (bytes32 maker) {
        if (key.length != 1952 || signature.length != 3309) revert BadLength();
        maker = makerOf(sha256(key), backup);
        Maker storage m = makers[maker];
        if (m.retired != 0) revert MakerRetired();
        if (seals[maker][file][note].time != 0) revert AlreadySealed();
        if (!check(file, note, key, backup, signature)) revert BadSignature();
        if (m.first == 0) m.first = uint64(block.timestamp);
        m.seals += 1;
        seals[maker][file][note] = Seal(uint64(block.timestamp), uint64(block.number));
        emit Sealed(maker, file, note, msg.sender);
    }

    /// @notice Ends a maker, for a lost or stolen first key. Seals from before stay as they are, new ones are refused.
    /// @param next the maker who goes on, or zero. Only this maker says so. The next one has not agreed to anything: follow it
    /// forwards, and never count the seals of this maker as seals of the next.
    /// @param since for a stolen key: do not trust what was recorded from this time on. Zero for a planned change.
    function retire(bytes32 keyHash, bytes32 backup, bytes32 next, uint64 since, bytes calldata signature) external returns (bytes32 maker) {
        if (signature.length != 7856) revert BadLength();
        maker = makerOf(keyHash, backup);
        if (makers[maker].retired != 0) revert MakerRetired();
        if (next == maker || makers[next].retired != 0) revert BadNext(); // so that no chain of makers can be a circle
        if (since > block.timestamp) revert BadSince();
        if (!_yes(SLH_DSA_SHA2_128S, abi.encodePacked(backup, retireMessage(maker, next, since), signature))) revert BadSignature();
        makers[maker].retired = uint64(block.timestamp);
        makers[maker].since = since;
        makers[maker].next = next;
        emit Retired(maker, next, since, msg.sender);
    }

    /// @notice Everything about one seal and its maker, in one question. A time of zero means: not recorded.
    function look(bytes32 maker, bytes32 file, bytes32 note) external view returns (uint64 time, uint64 number, uint64 first, uint64 retired, uint64 since, uint64 count, bytes32 next) {
        Seal storage s = seals[maker][file][note];
        Maker storage m = makers[maker];
        return (s.time, s.number, m.first, m.retired, m.since, m.seals, m.next);
    }

    /// A full word is an answer: 1 is yes, all else is no. Anything shorter, or an error, is no answer: a chain without the check,
    /// a check that is switched off, or too little gas. Then nothing is decided.
    function _yes(address precompile, bytes memory input) private view returns (bool) {
        (bool ok, bytes memory out) = precompile.staticcall(input);
        if (!ok || out.length != 32) revert NoAnswer();
        return abi.decode(out, (uint256)) == 1;
    }
}
