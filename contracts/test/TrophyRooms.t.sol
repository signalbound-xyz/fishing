// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {BaseTest} from "./Base.t.sol";
import {TrophyRooms, IFishOwners} from "../src/TrophyRooms.sol";

/// @notice The Trophy Rooms against the real game: fish are caught, sold (burned), listed and transferred by the
///         game's own contracts, and the rooms are asked what they show.
contract TrophyRoomsTest is BaseTest {
    TrophyRooms internal rooms;

    event Saved(address indexed angler, uint256 indexed id);
    event Removed(address indexed angler, uint256 indexed id);
    event Published(address indexed angler, bool published);
    event DesignChosen(address indexed angler, uint8 design);

    function setUp() public override {
        super.setUp();
        rooms = new TrophyRooms(IFishOwners(address(fish)));
    }

    function _one(uint256 id) internal pure returns (uint256[] memory a) {
        a = new uint256[](1);
        a[0] = id;
    }

    function _none() internal pure returns (uint256[] memory) {
        return new uint256[](0);
    }

    function _save(address who, uint256 id) internal {
        vm.prank(who);
        rooms.update(_one(id), _none());
    }

    /// @dev The fish of a room that its angler holds right now: what a page draws.
    function _shown(address who) internal view returns (uint256[] memory out) {
        (,,, uint256[] memory ids, bool[] memory held) = rooms.roomOf(who);
        uint256 n;
        for (uint256 i; i < ids.length; i++) {
            if (held[i]) n++;
        }
        out = new uint256[](n);
        uint256 k;
        for (uint256 i; i < ids.length; i++) {
            if (held[i]) out[k++] = ids[i];
        }
    }

    function test_aRoomThatNeverWasIsEmptyPrivateAndPlain() public view {
        (bool published, uint8 design, uint40 updatedAt, uint256[] memory ids, bool[] memory held) = rooms.roomOf(alice);
        assertFalse(published);
        assertEq(design, 0);
        assertEq(updatedAt, 0);
        assertEq(ids.length, 0);
        assertEq(held.length, 0);
        assertEq(rooms.savedCount(alice), 0);
    }

    function test_anAnglerSavesAFishTheyHold() public {
        uint256 id = _catch(alice, 0, 1);
        vm.expectEmit(true, true, false, false, address(rooms));
        emit Saved(alice, id);
        _save(alice, id);

        (,, uint40 updatedAt, uint256[] memory ids, bool[] memory held) = rooms.roomOf(alice);
        assertEq(ids.length, 1);
        assertEq(ids[0], id);
        assertTrue(held[0]);
        assertEq(updatedAt, block.timestamp);
        assertTrue(rooms.isSaved(alice, id));
        assertEq(rooms.savedCount(alice), 1);
    }

    function test_nobodySavesAFishThatIsNotTheirs() public {
        uint256 id = _catch(alice, 0, 2);
        // bob asks for alice's fish and for fish that do not exist: none of them enters his room
        uint256[] memory add = new uint256[](3);
        add[0] = id;
        add[1] = 0;
        add[2] = 999_999;
        vm.prank(bob);
        rooms.update(add, _none());
        assertEq(rooms.savedCount(bob), 0);
        assertFalse(rooms.isSaved(bob, id));
        // and alice's room is hers alone to change: there is no way to name another account
        assertEq(rooms.savedCount(alice), 0);
    }

    function test_oneAnglerCannotChangeAnothersRoom() public {
        uint256 id = _catch(alice, 0, 3);
        _save(alice, id);
        vm.startPrank(bob);
        rooms.update(_none(), _one(id));
        rooms.setPublished(true);
        rooms.setDesign(2);
        vm.stopPrank();

        (bool published, uint8 design,, uint256[] memory ids,) = rooms.roomOf(alice);
        assertFalse(published);
        assertEq(design, 0);
        assertEq(ids.length, 1);
        assertEq(ids[0], id);
    }

    function test_savingTwiceKeepsOneAndABatchSkipsWhatItCannotSave() public {
        uint256 a = _catch(alice, 0, 4);
        uint256 b = _catch(alice, 0, 5);
        uint256 notHers = _catch(bob, 0, 6);
        _save(alice, a);

        uint256[] memory add = new uint256[](4);
        add[0] = a;
        add[1] = notHers;
        add[2] = b;
        add[3] = b;
        vm.prank(alice);
        rooms.update(add, _none());

        assertEq(rooms.savedCount(alice), 2);
        assertTrue(rooms.isSaved(alice, a));
        assertTrue(rooms.isSaved(alice, b));
        assertFalse(rooms.isSaved(alice, notHers));
    }

    function test_removingTakesTheFishOutAndLeavesTheRest() public {
        uint256[] memory mine = new uint256[](4);
        for (uint256 i; i < 4; i++) {
            mine[i] = _catch(alice, 0, 10 + i);
        }
        vm.prank(alice);
        rooms.update(mine, _none());

        vm.expectEmit(true, true, false, false, address(rooms));
        emit Removed(alice, mine[1]);
        vm.prank(alice);
        rooms.update(_none(), _one(mine[1]));

        assertEq(rooms.savedCount(alice), 3);
        assertFalse(rooms.isSaved(alice, mine[1]));
        assertTrue(rooms.isSaved(alice, mine[0]));
        assertTrue(rooms.isSaved(alice, mine[2]));
        assertTrue(rooms.isSaved(alice, mine[3]));
        // removing what is not there changes nothing, and the last one can go too
        vm.startPrank(alice);
        rooms.update(_none(), _one(mine[1]));
        rooms.update(_none(), _one(mine[3]));
        vm.stopPrank();
        assertEq(rooms.savedCount(alice), 2);
        uint256[] memory shown = _shown(alice);
        assertEq(shown.length, 2);
    }

    function test_oneCallRemovesThenAdds() public {
        uint256 a = _catch(alice, 0, 20);
        uint256 b = _catch(alice, 0, 21);
        _save(alice, a);
        vm.prank(alice);
        rooms.update(_one(b), _one(a));
        assertFalse(rooms.isSaved(alice, a));
        assertTrue(rooms.isSaved(alice, b));
        // a fish named in both lists is taken out and put back
        vm.prank(alice);
        rooms.update(_one(b), _one(b));
        assertTrue(rooms.isSaved(alice, b));
        assertEq(rooms.savedCount(alice), 1);
    }

    function test_aSoldFishIsNoLongerShown() public {
        uint256 keep = _catch(alice, 0, 30);
        uint256 sell = _catch(alice, 0, 31);
        uint256[] memory both = new uint256[](2);
        both[0] = keep;
        both[1] = sell;
        vm.startPrank(alice);
        rooms.update(both, _none());
        game.sellFish(_one(sell));
        vm.stopPrank();

        uint256[] memory shown = _shown(alice);
        assertEq(shown.length, 1);
        assertEq(shown[0], keep);
        // it is still in the list until its angler removes it, and removing a fish that is gone works
        assertEq(rooms.savedCount(alice), 2);
        vm.prank(alice);
        rooms.update(_none(), _one(sell));
        assertEq(rooms.savedCount(alice), 1);
    }

    function test_aFishGivenAwayLeavesTheRoomAndDoesNotEnterTheOther() public {
        uint256 id = _catch(alice, 0, 40);
        _save(alice, id);
        vm.prank(alice);
        fish.transferFrom(alice, bob, id);

        assertEq(_shown(alice).length, 0);
        assertEq(_shown(bob).length, 0);
        // the new holder may save it; the old one may not save it again
        _save(bob, id);
        assertEq(_shown(bob).length, 1);
        vm.startPrank(alice);
        rooms.update(_none(), _one(id));
        rooms.update(_one(id), _none());
        vm.stopPrank();
        assertEq(rooms.savedCount(alice), 0);
    }

    function test_aFishOnTheMarketIsNotShownAndComesBackWhenTheListingIsCancelled() public {
        uint256 id = _catch(alice, 0, 50);
        _save(alice, id);
        vm.startPrank(alice);
        fish.approve(address(market), id);
        market.list(address(fish), id, 1e18);
        vm.stopPrank();
        assertEq(_shown(alice).length, 0);

        vm.prank(alice);
        market.cancel(address(fish), id);
        assertEq(_shown(alice).length, 1);
    }

    function test_publishingIsTheAnglersOwnSwitch() public {
        vm.expectEmit(true, false, false, true, address(rooms));
        emit Published(alice, true);
        vm.prank(alice);
        rooms.setPublished(true);
        (bool published,,,,) = rooms.roomOf(alice);
        assertTrue(published);
        (bool bobs,,,,) = rooms.roomOf(bob);
        assertFalse(bobs);

        vm.prank(alice);
        rooms.setPublished(false);
        (published,,,,) = rooms.roomOf(alice);
        assertFalse(published);
    }

    function test_theDesignIsOneOfThree() public {
        vm.expectEmit(true, false, false, true, address(rooms));
        emit DesignChosen(alice, 2);
        vm.prank(alice);
        rooms.setDesign(2);
        (, uint8 design,,,) = rooms.roomOf(alice);
        assertEq(design, 2);

        vm.prank(alice);
        vm.expectRevert(TrophyRooms.BadDesign.selector);
        rooms.setDesign(3);
    }

    function test_aRoomHoldsNoMoreThanItsLimit() public {
        // a collection that mints at will: the limit is about the list, not about the game
        FreeFish free = new FreeFish();
        TrophyRooms big = new TrophyRooms(IFishOwners(address(free)));
        uint256 max = big.MAX_SAVED();
        uint256[] memory all = new uint256[](max);
        for (uint256 i; i < max; i++) {
            all[i] = i + 1;
            free.give(alice, i + 1);
        }
        free.give(alice, max + 1);
        vm.startPrank(alice);
        big.update(all, _none());
        assertEq(big.savedCount(alice), max);

        vm.expectRevert(TrophyRooms.RoomFull.selector);
        big.update(_one(max + 1), _none());
        // making room and filling it again is one call
        big.update(_one(max + 1), _one(1));
        vm.stopPrank();
        assertEq(big.savedCount(alice), max);
        assertTrue(big.isSaved(alice, max + 1));
        assertFalse(big.isSaved(alice, 1));
        (,,, uint256[] memory ids, bool[] memory held) = big.roomOf(alice);
        assertEq(ids.length, max);
        for (uint256 i; i < max; i++) {
            assertTrue(held[i]);
        }
    }

    function test_theRoomsMoveNothingAndTakeNoPayment() public {
        (bool ok,) = address(rooms).call{value: 1 wei}("");
        assertFalse(ok);
        assertEq(address(rooms).balance, 0);
    }

    function testFuzz_theListAndItsIndexAgree(uint8[24] memory steps) public {
        FreeFish free = new FreeFish();
        TrophyRooms r = new TrophyRooms(IFishOwners(address(free)));
        for (uint256 id = 1; id <= 8; id++) {
            free.give(alice, id);
        }
        bool[9] memory want;
        vm.startPrank(alice);
        for (uint256 i; i < steps.length; i++) {
            uint256 id = (steps[i] % 8) + 1;
            if (steps[i] >= 128) {
                r.update(_one(id), _none());
                want[id] = true;
            } else {
                r.update(_none(), _one(id));
                want[id] = false;
            }
        }
        vm.stopPrank();
        (,,, uint256[] memory ids,) = r.roomOf(alice);
        uint256 n;
        for (uint256 id = 1; id <= 8; id++) {
            assertEq(r.isSaved(alice, id), want[id]);
            if (want[id]) n++;
        }
        assertEq(ids.length, n);
        // no fish twice
        for (uint256 i; i < ids.length; i++) {
            assertTrue(want[ids[i]]);
            for (uint256 j = i + 1; j < ids.length; j++) {
                assertTrue(ids[i] != ids[j]);
            }
        }
    }
}

/// @dev A collection where the test decides who holds what.
contract FreeFish {
    mapping(uint256 => address) internal _holder;

    function give(address to, uint256 id) external {
        _holder[id] = to;
    }

    function ownerOf(uint256 id) external view returns (address holder) {
        holder = _holder[id];
        require(holder != address(0), "no such fish");
    }
}
