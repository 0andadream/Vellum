// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title Vellum Invoice NFT
/// @notice ERC-721 for a single AI-verified trade receivable. Mint is gated by an
///         EIP-712 authorization from the off-chain verifier (Grok pipeline).
contract InvoiceNFT is ERC721, ERC721URIStorage, Ownable, EIP712 {
    using ECDSA for bytes32;

    bytes32 public constant MINT_TYPEHASH = keccak256(
        "MintAuthorization(address to,string tokenURI,bytes32 docHash,bytes32 verificationHash,uint256 riskScore,uint256 faceValue,uint256 dueDate,uint256 deadline,uint256 nonce)"
    );

    struct Asset {
        bytes32 docHash;
        bytes32 verificationHash;
        uint64 riskScore;
        uint128 faceValue;
        uint64 dueDate;
        address originator;
    }

    address public verifier;
    uint256 public nextId = 1;
    mapping(address => uint256) public nonces;
    mapping(uint256 => Asset) public assets;
    mapping(bytes32 => bool) public usedVerification;

    event VerifierUpdated(address indexed previous, address indexed current);
    event InvoiceMinted(
        uint256 indexed tokenId,
        address indexed to,
        bytes32 docHash,
        bytes32 verificationHash,
        uint256 riskScore,
        uint256 faceValue,
        uint256 dueDate
    );

    error InvalidVerifier();
    error ExpiredAuth();
    error InvalidSignature();
    error VerificationReuse();
    error ZeroAddress();

    constructor(address verifier_, address initialOwner)
        ERC721("Vellum Invoice", "VINV")
        EIP712("VellumInvoiceNFT", "1")
        Ownable(initialOwner)
    {
        if (verifier_ == address(0) || initialOwner == address(0)) revert ZeroAddress();
        verifier = verifier_;
    }

    function DOMAIN_SEPARATOR() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function setVerifier(address verifier_) external onlyOwner {
        if (verifier_ == address(0)) revert ZeroAddress();
        emit VerifierUpdated(verifier, verifier_);
        verifier = verifier_;
    }

    function mintWithAuth(
        address to,
        string calldata tokenURI_,
        bytes32 docHash,
        bytes32 verificationHash,
        uint256 riskScore,
        uint256 faceValue,
        uint256 dueDate,
        uint256 deadline,
        bytes calldata signature
    ) external returns (uint256 tokenId) {
        if (to == address(0)) revert ZeroAddress();
        if (block.timestamp > deadline) revert ExpiredAuth();
        if (usedVerification[verificationHash]) revert VerificationReuse();
        if (riskScore > 100) revert InvalidSignature();

        uint256 nonce = nonces[to];
        bytes32 structHash = keccak256(
            abi.encode(
                MINT_TYPEHASH,
                to,
                keccak256(bytes(tokenURI_)),
                docHash,
                verificationHash,
                riskScore,
                faceValue,
                dueDate,
                deadline,
                nonce
            )
        );
        address recovered = ECDSA.recover(_hashTypedDataV4(structHash), signature);
        if (recovered != verifier) revert InvalidSignature();

        // effects
        nonces[to] = nonce + 1;
        usedVerification[verificationHash] = true;
        tokenId = nextId++;
        assets[tokenId] = Asset({
            docHash: docHash,
            verificationHash: verificationHash,
            riskScore: uint64(riskScore),
            faceValue: uint128(faceValue),
            dueDate: uint64(dueDate),
            originator: to
        });

        _safeMint(to, tokenId);
        _setTokenURI(tokenId, tokenURI_);

        emit InvoiceMinted(tokenId, to, docHash, verificationHash, riskScore, faceValue, dueDate);
    }

    function tokenURI(uint256 tokenId) public view override(ERC721, ERC721URIStorage) returns (string memory) {
        return super.tokenURI(tokenId);
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, ERC721URIStorage)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
