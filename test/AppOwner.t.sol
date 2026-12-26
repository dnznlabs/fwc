// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {App} from "../src/App.sol";
import {Ownable} from "solady/auth/Ownable.sol";
import {SSTORE2} from "solady/utils/SSTORE2.sol";

/// @dev Who may change `App`, and that it is never left with nobody who can.
contract AppOwnerTest is Test {
    event ChunksSet(uint256 count, bool gzipped);
    event VersionSet(string version);
    event AppLocked();

    App app;
    address owner = makeAddr("owner");
    address dao = makeAddr("dao");

    function setUp() public {
        app = new App(owner, "v0.1");
    }

    function _one(bytes memory a) internal returns (address[] memory ptrs) {
        ptrs = new address[](1);
        ptrs[0] = SSTORE2.write(a);
    }

    function test_constructorRefusesNoOwner() public {
        vm.expectRevert(App.NoOwner.selector);
        new App(address(0), "v0.1");
    }

    /// @dev Renouncing would freeze the page without `lock()`'s checks and leave `locked` false.
    function test_renounceIsRefused() public {
        vm.prank(owner);
        vm.expectRevert(App.NoOwner.selector);
        app.renounceOwnership();
        assertEq(app.owner(), owner);
    }

    function test_renounceIsOwnerOnly() public {
        vm.expectRevert(Ownable.Unauthorized.selector);
        app.renounceOwnership();
    }

    function test_transferToZeroIsRefused() public {
        vm.prank(owner);
        vm.expectRevert(Ownable.NewOwnerIsZeroAddress.selector);
        app.transferOwnership(address(0));
    }

    function test_setVersionIsOwnerOnly() public {
        vm.expectRevert(Ownable.Unauthorized.selector);
        app.setVersion("v9");
        assertEq(app.version(), "v0.1");
    }

    function test_setVersionEmits() public {
        vm.expectEmit(address(app));
        emit VersionSet("v0.2");
        vm.prank(owner);
        app.setVersion("v0.2");
        assertEq(app.version(), "v0.2");
    }

    function test_setChunksAndLockEmit() public {
        address[] memory ptrs = _one("a");
        vm.expectEmit(address(app));
        emit ChunksSet(1, true);
        vm.prank(owner);
        app.setChunks(ptrs, true);

        vm.expectEmit(address(app));
        emit AppLocked();
        vm.prank(owner);
        app.lock();
    }

    /// @dev The move to the DAO: the new owner asks, the old one completes. A wrong address never
    ///      asks, so it never owns. After it, the old owner can change nothing.
    function test_handoverToTheDao() public {
        vm.prank(dao);
        app.requestOwnershipHandover();
        vm.prank(owner);
        app.completeOwnershipHandover(dao);
        assertEq(app.owner(), dao);

        address[] memory ptrs = _one("a");
        vm.prank(owner);
        vm.expectRevert(Ownable.Unauthorized.selector);
        app.setChunks(ptrs, false);
        vm.prank(dao);
        app.setChunks(ptrs, false);
        assertEq(app.html(), "a");
    }

    /// @dev A refused `setChunks` leaves the page and its flag as they were.
    function test_refusedSetChunksChangesNothing() public {
        address[] memory good = _one("a");
        vm.prank(owner);
        app.setChunks(good, true);

        address[] memory bad = new address[](2);
        bad[0] = good[0];
        bad[1] = makeAddr("no code");
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(App.CodelessChunk.selector, bad[1]));
        app.setChunks(bad, false);
        assertEq(app.chunkCount(), 1);
        assertTrue(app.gzipped());
    }

    /// @dev A shorter list replaces a longer one whole.
    function test_shorterListReplacesLonger() public {
        address[] memory two = new address[](2);
        two[0] = SSTORE2.write("a");
        two[1] = SSTORE2.write("b");
        vm.startPrank(owner);
        app.setChunks(two, false);
        app.setChunks(_one("c"), false);
        vm.stopPrank();
        assertEq(app.chunkCount(), 1);
        assertEq(app.html(), "c");
    }
}
