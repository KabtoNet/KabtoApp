// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @title Kabto: try to break it
/// @notice Forge one post-quantum signature and take all the $KABTO that lies here. If nobody does until END, anyone may burn it.
///
/// Nobody knows the secret key, the makers of this contract included: the public key was not made from a secret, it is worked
/// out from the words below. Every string of 1952 bytes is a valid ML-DSA-65 key, and these bytes are 61 hashes in a row. So a
/// signature that fits can only be forged, or come from a mistake in the check that is built into X Layer, or in this contract.
/// We expect that nobody succeeds. That is the point.
///
/// No owner, no upgrade, no way back: who puts tokens here cannot take them out again. Not reviewed by an outside firm.
contract KabtoPrize {
    address private constant ML_DSA_65 = 0x786C617965720000000000000000000000000100;
    address public constant TOKEN = 0xa965a7468286Dd7914BB5068f7092A973cA17777; // $KABTO
    address public constant BURN = 0x000000000000000000000000000000000000dEaD;
    uint256 public constant END = 1799280000; // 7 January 2027, 00:00 UTC
    string public constant WORDS = "Kabto: try to break it. Nobody knows the key to these words.";

    event Won(address indexed winner, uint256 amount);
    event Burned(uint256 amount);

    error TooLate();
    error TooEarly();
    error BadLength();
    error BadSignature();
    error NoAnswer(); // the chain could not check: this says nothing about the signature
    error Nothing();
    error NotMoved();

    /// @notice The public key: sha256(WORDS, 0), sha256(WORDS, 1) and so on to 60, one after the other. The number is one byte.
    function key() public pure returns (bytes memory out) {
        out = new bytes(1952);
        for (uint256 i = 0; i < 61; i++) {
            bytes32 h = sha256(abi.encodePacked(WORDS, uint8(i)));
            assembly { mstore(add(add(out, 32), mul(i, 32)), h) }
        }
    }

    /// @notice What has to be signed. It names the winner, so nobody can take a signature from somebody else and use it.
    function message(address winner) public view returns (bytes32) {
        return sha256(abi.encodePacked("Kabto prize v1\n", block.chainid, address(this), winner));
    }

    /// @notice Is this signature good? Free to ask.
    function check(address winner, bytes calldata signature) public view returns (bool) {
        if (signature.length != 3309) revert BadLength();
        (bool ok, bytes memory out) = ML_DSA_65.staticcall(abi.encodePacked(key(), signature, message(winner)));
        if (!ok || out.length != 32) revert NoAnswer();
        return abi.decode(out, (uint256)) == 1;
    }

    /// @notice Takes everything that lies here, for a signature that fits. Anyone may bring it for the winner.
    function claim(address winner, bytes calldata signature) external {
        if (block.timestamp >= END) revert TooLate();
        if (!check(winner, signature)) revert BadSignature();
        emit Won(winner, _all(winner));
    }

    /// @notice From END on: sends everything that lies here to an address nobody is known to control. Anyone may do it.
    function burn() external {
        if (block.timestamp < END) revert TooEarly();
        emit Burned(_all(BURN));
    }

    function _all(address to) private returns (uint256 amount) {
        (bool ok, bytes memory out) = TOKEN.call(abi.encodeWithSignature("balanceOf(address)", address(this)));
        if (!ok || out.length != 32) revert NotMoved();
        amount = abi.decode(out, (uint256));
        if (amount == 0) revert Nothing();
        (ok, out) = TOKEN.call(abi.encodeWithSignature("transfer(address,uint256)", to, amount));
        if (!ok || (out.length != 0 && (out.length != 32 || abi.decode(out, (uint256)) != 1))) revert NotMoved();
    }
}
