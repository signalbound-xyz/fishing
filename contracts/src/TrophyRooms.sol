// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @dev What the rooms ask of the fish collection (src/FishNFT.sol): who holds a fish. Reverts for a fish that
///      does not exist, a burned one among them.
interface IFishOwners {
    function ownerOf(uint256 id) external view returns (address);
}

/// @title Trophy Rooms: the fish an angler chose to keep on show.
/// @notice An account's room is a list of fish it saved, the design the room wears and whether the angler
///         published it. That is all there is: a room moves nothing, holds nothing, pays nothing and changes
///         nothing in the game. The game does not know this contract, and this contract has no owner, no
///         settings and no upgrade.
///
///         Only the account itself changes its room: there is no signature to check and no operator, `msg.sender`
///         is the angler.
///
///         A room never claims a fish the account does not hold. A fish can be saved only by its holder, and a
///         room is read with the holder checked again (`roomOf`): a fish that was sold, transferred or burned
///         since is still in the list, marked as not held, until its angler removes it.
///
///         Everything here is public, as everything on a chain is: `published` does not hide the list, it says
///         whether the angler wants the room shown as their public page. A page that shows rooms shows only the
///         published ones.
///
///         The design is the angler's wish, a number. Which designs an account has earned is the game's
///         knowledge (what it has discovered), and whoever draws a room checks the wish against it. It is not
///         checked here, so that this contract depends on nothing but the fish collection.
contract TrophyRooms {
    /// @notice How many fish one room keeps.
    uint256 public constant MAX_SAVED = 256;
    /// @notice The designs are numbered from 0, the plain room, to DESIGNS - 1.
    uint8 public constant DESIGNS = 3;

    IFishOwners public immutable fish;

    struct Room {
        bool published;
        uint8 design;
        /// When the room was last changed, unix seconds; 0 for a room that never was.
        uint40 updatedAt;
        /// The saved fish, in no particular order.
        uint256[] ids;
        /// Fish id to its place in `ids`, plus one; 0 for a fish that is not saved.
        mapping(uint256 => uint256) place;
    }

    mapping(address => Room) internal _rooms;

    error RoomFull();
    error BadDesign();

    event Saved(address indexed angler, uint256 indexed id);
    event Removed(address indexed angler, uint256 indexed id);
    event Published(address indexed angler, bool published);
    event DesignChosen(address indexed angler, uint8 design);

    constructor(IFishOwners fish_) {
        fish = fish_;
    }

    /// @notice Changes the sender's room: takes `remove` out of it, then puts `add` in.
    /// @dev    Forgiving on purpose, so that a batch made a moment ago still goes through: a fish to add that the
    ///         sender does not hold (it was sold in between) or has already saved is skipped, and so is a fish to
    ///         remove that is not in the room. Anything can be removed, held or not. What does revert is a room
    ///         that would grow past MAX_SAVED.
    function update(uint256[] calldata add, uint256[] calldata remove) external {
        Room storage r = _rooms[msg.sender];
        for (uint256 i; i < remove.length; i++) {
            _remove(r, remove[i]);
        }
        for (uint256 i; i < add.length; i++) {
            uint256 id = add[i];
            if (r.place[id] != 0 || !_holds(msg.sender, id)) continue;
            if (r.ids.length == MAX_SAVED) revert RoomFull();
            r.ids.push(id);
            r.place[id] = r.ids.length;
            emit Saved(msg.sender, id);
        }
        r.updatedAt = uint40(block.timestamp);
    }

    /// @notice Shows the sender's room as their public page, or takes it down.
    function setPublished(bool published) external {
        Room storage r = _rooms[msg.sender];
        r.published = published;
        r.updatedAt = uint40(block.timestamp);
        emit Published(msg.sender, published);
    }

    /// @notice The design the sender wants their room to wear.
    function setDesign(uint8 design) external {
        if (design >= DESIGNS) revert BadDesign();
        Room storage r = _rooms[msg.sender];
        r.design = design;
        r.updatedAt = uint40(block.timestamp);
        emit DesignChosen(msg.sender, design);
    }

    /// @notice An account's room. `held[i]` says whether the account holds `ids[i]` right now: a room is drawn
    ///         from the held ones only.
    function roomOf(address angler)
        external
        view
        returns (bool published, uint8 design, uint40 updatedAt, uint256[] memory ids, bool[] memory held)
    {
        Room storage r = _rooms[angler];
        ids = r.ids;
        held = new bool[](ids.length);
        for (uint256 i; i < ids.length; i++) {
            held[i] = _holds(angler, ids[i]);
        }
        return (r.published, r.design, r.updatedAt, ids, held);
    }

    /// @notice How many fish are in an account's list, held or not: what counts against MAX_SAVED.
    function savedCount(address angler) external view returns (uint256) {
        return _rooms[angler].ids.length;
    }

    function isSaved(address angler, uint256 id) external view returns (bool) {
        return _rooms[angler].place[id] != 0;
    }

    function _remove(Room storage r, uint256 id) internal {
        uint256 place = r.place[id];
        if (place == 0) return;
        uint256 last = r.ids[r.ids.length - 1];
        if (last != id) {
            r.ids[place - 1] = last;
            r.place[last] = place;
        }
        r.ids.pop();
        delete r.place[id];
        emit Removed(msg.sender, id);
    }

    function _holds(address angler, uint256 id) internal view returns (bool) {
        try fish.ownerOf(id) returns (address holder) {
            return holder == angler;
        } catch {
            return false;
        }
    }
}
