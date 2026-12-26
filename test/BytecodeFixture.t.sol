// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {BytecodeFixture} from "./helpers/BytecodeFixture.sol";

/// Something small for the fixture to deploy.
contract Sample {
    uint256 public number;

    function increment() external {
        number++;
    }
}

contract BytecodeFixtureTest is Test {
    // The row in test/fixtures/bytecode/PROVENANCE.md.
    string constant PATH = "test/fixtures/bytecode/create2-deployer.hex";
    address constant DEPLOYER = 0x4e59b44847b379578588920cA78FbF26c0B4956C;
    uint256 constant LENGTH = 69;
    bytes32 constant CODEHASH = 0x2fa86add0aed31f33a762c9d88e807c475bd51d0f52bd0955754b2608f7e4989;

    function load(address target, uint256 length, bytes32 codehash) external {
        BytecodeFixture.etch(target, PATH, length, codehash);
    }

    /// The fixture behaves as the contract it claims to be: a salt and init code sent to it land
    /// at the CREATE2 address.
    function test_fixtureDeploysAtTheCreate2Address() public {
        this.load(DEPLOYER, LENGTH, CODEHASH);
        bytes memory init = type(Sample).creationCode;
        address expected = vm.computeCreate2Address(bytes32(0), keccak256(init), DEPLOYER);

        (bool ok, bytes memory ret) = DEPLOYER.call(abi.encodePacked(bytes32(0), init));

        assertTrue(ok);
        assertEq(ret, abi.encodePacked(expected));
        assertEq(expected.code, type(Sample).runtimeCode);
    }

    function test_wrongLengthIsRefused() public {
        vm.expectRevert(abi.encodeWithSelector(BytecodeFixture.FixtureLength.selector, PATH, 69, 70));
        this.load(DEPLOYER, 70, CODEHASH);
    }

    function test_wrongCodehashIsRefused() public {
        vm.expectRevert(abi.encodeWithSelector(BytecodeFixture.FixtureCodehash.selector, PATH, CODEHASH, bytes32(0)));
        this.load(DEPLOYER, LENGTH, bytes32(0));
    }
}
