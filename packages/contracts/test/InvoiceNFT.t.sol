// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {InvoiceNFT} from "../src/InvoiceNFT.sol";

contract InvoiceNFTTest is Test {
    InvoiceNFT internal nft;
    uint256 internal verifierPk = 0xA11CE;
    address internal verifier;
    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);

    bytes32 internal constant TYPEHASH = keccak256(
        "MintAuthorization(address to,string tokenURI,bytes32 docHash,bytes32 verificationHash,uint256 riskScore,uint256 faceValue,uint256 dueDate,uint256 deadline,uint256 nonce)"
    );

    function setUp() public {
        verifier = vm.addr(verifierPk);
        nft = new InvoiceNFT(verifier, address(this));
        alice = makeAddr("alice");
    }

    function _sign(
        address to,
        string memory uri,
        bytes32 docHash,
        bytes32 verHash,
        uint256 risk,
        uint256 face,
        uint256 due,
        uint256 deadline,
        uint256 nonce
    ) internal view returns (bytes memory) {
        bytes32 structHash = keccak256(
            abi.encode(
                TYPEHASH,
                to,
                keccak256(bytes(uri)),
                docHash,
                verHash,
                risk,
                face,
                due,
                deadline,
                nonce
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", nft.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(verifierPk, digest);
        return abi.encodePacked(r, s, v);
    }

    function testMintWithValidSig() public {
        bytes32 doc = keccak256("doc");
        bytes32 ver = keccak256("ver");
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _sign(alice, "ipfs://meta", doc, ver, 22, 24_960e6, 1_789_632_000, deadline, 0);

        vm.prank(alice);
        uint256 id = nft.mintWithAuth(alice, "ipfs://meta", doc, ver, 22, 24_960e6, 1_789_632_000, deadline, sig);
        assertEq(id, 1);
        assertEq(nft.ownerOf(1), alice);
        assertEq(nft.nonces(alice), 1);
        (,, uint64 risk, uint128 face,,) = nft.assets(1);
        assertEq(risk, 22);
        assertEq(face, 24_960e6);
    }

    function testRejectBadSigner() public {
        bytes32 doc = keccak256("doc");
        bytes32 ver = keccak256("ver");
        uint256 deadline = block.timestamp + 1 hours;
        uint256 evilPk = 0xBAD;
        bytes32 structHash = keccak256(
            abi.encode(TYPEHASH, alice, keccak256(bytes("ipfs://x")), doc, ver, 1, 1, 1, deadline, uint256(0))
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", nft.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(evilPk, digest);

        vm.expectRevert(InvoiceNFT.InvalidSignature.selector);
        nft.mintWithAuth(alice, "ipfs://x", doc, ver, 1, 1, 1, deadline, abi.encodePacked(r, s, v));
    }

    function testRejectExpired() public {
        bytes32 doc = keccak256("doc");
        bytes32 ver = keccak256("ver");
        uint256 deadline = block.timestamp - 1;
        bytes memory sig = _sign(alice, "ipfs://m", doc, ver, 1, 1, 1, deadline, 0);
        vm.expectRevert(InvoiceNFT.ExpiredAuth.selector);
        nft.mintWithAuth(alice, "ipfs://m", doc, ver, 1, 1, 1, deadline, sig);
    }

    function testRejectReuse() public {
        bytes32 doc = keccak256("doc");
        bytes32 ver = keccak256("same");
        uint256 deadline = block.timestamp + 1 days;
        bytes memory sig1 = _sign(alice, "ipfs://a", doc, ver, 10, 100, 1, deadline, 0);
        nft.mintWithAuth(alice, "ipfs://a", doc, ver, 10, 100, 1, deadline, sig1);

        bytes memory sig2 = _sign(alice, "ipfs://b", keccak256("other"), ver, 10, 100, 1, deadline, 1);
        vm.expectRevert(InvoiceNFT.VerificationReuse.selector);
        nft.mintWithAuth(alice, "ipfs://b", keccak256("other"), ver, 10, 100, 1, deadline, sig2);
    }
}
