"""What the table forgot to put away.

Every test here is a bug that was found by walking random tables through the
real API and checking, after each step, that the room was quiet, that its books
balanced and that it was telling the truth about itself. They share one shape:
something set for one moment — a flag, an appointment, a credential, a clock —
that outlived it.
"""

from __future__ import annotations

import pytest

from test_tournament import (  # noqa: F401  (client and clock are fixtures)
    act,
    again,
    auth,
    books_balance,
    bust,
    buy,
    client,
    clock,
    control,
    create_room,
    fold_everyone_but,
    fold_until_hand_over,
    join,
    kick,
    leave,
    main,
    plan,
    rig_hand,
    set_rules,
    show,
    start,
    state,
    table,
)


def load(client, room_id):
    return client.portal.call(main.load_room, room_id)


def save(client, room):
    client.portal.call(main.save_room, room)


def shove_until_somebody_is_out(client, clock, room_id, ids):
    """All-in every hand until the table is down to one stack, and stop there."""
    for _ in range(80):
        view = state(client, room_id, ids[0])
        if view["room"]["phase"] == "handover":
            if len([p for p in view["players"] if p["chips"] > 0]) < 2:
                return view
            clock.advance(main.HANDOVER_MAX_SECONDS + 1)
            continue
        actor = view["actorId"]
        legal = state(client, room_id, actor)["legal"]
        if legal["canRaise"]:
            act(client, room_id, actor, "raise", legal["maxRaise"])
        else:
            act(client, room_id, actor, "call")
    raise AssertionError("nobody ever went out")


# --------------------------------------------------------------------------- #
# The end of the night, and taking it back
# --------------------------------------------------------------------------- #
REBUYS = dict(rebuyLevels=2, rebuysPerPlayer=1, levelMinutes=30, actionSeconds=0)


def test_waiting_for_a_rebuy_does_not_leave_the_room_asking_for_the_lock(client, clock):
    """`finishAt` stayed in the past, so every poll took the lock and rewrote
    the room, for as long as the rebuy window was open."""
    room_id, ids = table(client, 2, **REBUYS)
    start(client, room_id, ids[0])
    shove_until_somebody_is_out(client, clock, room_id, ids)

    clock.advance(main.HANDOVER_MAX_SECONDS + 1)
    view = state(client, room_id, ids[0])
    assert view["room"]["phase"] == "handover", "somebody can still come back"
    room = load(client, room_id)
    assert main._work_due(room, clock.now) == []
    assert room["closeAt"], "and the night still ends by itself when they cannot"
    assert view["room"]["waitingForRebuy"] is True


def test_buying_back_in_is_not_the_last_hand(client, clock):
    """The flag that said "the night is over" survived the night not being over,
    and every hand after it was announced as the last one."""
    room_id, ids = table(client, 2, **REBUYS)
    start(client, room_id, ids[0])
    over = shove_until_somebody_is_out(client, clock, room_id, ids)
    assert over["room"]["nightOver"] is False, "somebody can still come back"
    assert over["room"]["waitingForRebuy"] is True
    out = next(p["id"] for p in over["players"] if p["chips"] == 0)

    assert buy(client, room_id, out).status_code == 200
    view = state(client, room_id, ids[0])
    assert view["room"]["lastHand"] is False
    assert view["room"]["nightOver"] is False
    assert load(client, room_id)["finishAt"] is None

    clock.advance(main.HANDOVER_MAX_SECONDS + 1)
    view = state(client, room_id, ids[0])
    assert view["room"]["phase"] == "hand"
    assert view["room"]["lastHand"] is False


def test_a_latecomer_saves_a_table_that_was_about_to_close(client, clock):
    room_id, ids = table(client, 2, lateEntryLevels=4, levelMinutes=30, actionSeconds=0)
    start(client, room_id, ids[0])
    shove_until_somebody_is_out(client, clock, room_id, ids)
    join(client, room_id, "Late")

    clock.advance(main.HANDOVER_MAX_SECONDS + 1)
    view = state(client, room_id, ids[0])
    assert view["room"]["phase"] == "hand"
    assert view["room"]["lastHand"] is False


def test_calling_the_last_hand_between_hands_does_not_say_it_is_over(client, clock):
    """There is one more to play, and the host still needs the deal button."""
    room_id, ids = table(client, 3, actionSeconds=0, levelMinutes=0)
    start(client, room_id, ids[0])
    fold_until_hand_over(client, room_id, ids)
    control(client, room_id, ids[0], "last-hand")
    view = state(client, room_id, ids[0])
    assert view["room"]["lastHand"] is True
    assert view["room"]["nightOver"] is False

    assert start(client, room_id, ids[0]).status_code == 200
    fold_until_hand_over(client, room_id, ids)
    assert state(client, room_id, ids[0])["room"]["nightOver"] is True


def test_a_rebuy_does_not_push_back_a_deal_already_on_its_way(client, clock):
    room_id, ids = table(client, 3, addOn=True, **REBUYS)
    start(client, room_id, ids[0])
    fold_until_hand_over(client, room_id, ids)
    due = load(client, room_id)["autoDealAt"]
    clock.advance(3)
    assert buy(client, room_id, ids[1], "add-on").status_code == 200
    assert load(client, room_id)["autoDealAt"] == due


def test_a_window_the_ladder_never_reaches_never_closes(client, clock):
    """The clock stops on the last rung, so "until level 99" has no moment."""
    room_id, ids = table(client, 2, rebuyLevels=99, levelMinutes=1, actionSeconds=0)
    start(client, room_id, ids[0])
    clock.advance(60 * 60 * 5)
    assert main._window_closes_at(load(client, room_id), 99) is None


def test_the_host_can_end_a_night_nobody_is_coming_back_to(client, clock):
    """Fixed blinds and rebuys: the window never shuts, so without this the
    winner sat at a table that could neither deal nor finish."""
    room_id, ids = table(
        client, 2, rebuyLevels=2, rebuysPerPlayer=1, levelMinutes=0, actionSeconds=0
    )
    start(client, room_id, ids[0])
    shove_until_somebody_is_out(client, clock, room_id, ids)
    clock.advance(main.HANDOVER_MAX_SECONDS + 1)
    assert state(client, room_id, ids[0])["room"]["phase"] == "handover"

    assert control(client, room_id, ids[0], "last-hand").status_code == 200
    view = state(client, room_id, ids[0])
    assert view["room"]["phase"] == "finished"
    assert len(view["standings"]) == 2


def test_a_stopped_table_still_says_who_won(client, clock):
    room_id, ids = table(client, 2, actionSeconds=0, levelMinutes=0)
    start(client, room_id, ids[0])
    shove_until_somebody_is_out(client, clock, room_id, ids)
    control(client, room_id, ids[0], "pause")
    clock.advance(main.HANDOVER_MAX_SECONDS + 1)
    assert state(client, room_id, ids[0])["room"]["phase"] == "finished"


def test_the_last_hand_closes_even_if_everybody_stepped_away(client, clock):
    room_id, ids = table(client, 3, actionSeconds=0, levelMinutes=0)
    start(client, room_id, ids[0])
    control(client, room_id, ids[0], "last-hand")
    fold_until_hand_over(client, room_id, ids)
    room = load(client, room_id)
    for pid in ids:
        room["players"][pid]["sittingOut"] = True
    save(client, room)
    clock.advance(main.HANDOVER_MAX_SECONDS + 1)
    assert state(client, room_id, ids[0])["room"]["phase"] == "finished"


def test_leaving_does_not_cut_the_final_hand_short(client, clock):
    """The loser tapping "leave" put the podium over the hand everybody else
    was still watching."""
    room_id, ids = table(client, 2, actionSeconds=0, levelMinutes=0)
    start(client, room_id, ids[0])
    view = shove_until_somebody_is_out(client, clock, room_id, ids)
    loser = next(p["id"] for p in view["players"] if p["chips"] == 0)
    winner = next(p["id"] for p in view["players"] if p["chips"] > 0)
    assert leave(client, room_id, loser).status_code == 200
    assert state(client, room_id, winner)["room"]["phase"] == "handover"
    clock.advance(main.HANDOVER_MAX_SECONDS + 1)
    done = state(client, room_id, winner)
    assert done["room"]["phase"] == "finished"
    assert len(done["standings"]) == 2


def last_hand_with_somebody_out(client, clock, **rules):
    """Three players, one of them bust, and the hand the host called has been
    played with two stacks still standing."""
    room_id, ids = table(client, 3, actionSeconds=0, **rules)
    room = load(client, room_id)
    room["players"][ids[0]]["chips"] = 2000
    room["players"][ids[2]]["chips"] = 0
    save(client, room)
    start(client, room_id, ids[0])
    control(client, room_id, ids[0], "last-hand")
    fold_until_hand_over(client, room_id, ids[:2])
    assert state(client, room_id, ids[0])["room"]["nightOver"] is True
    return room_id, ids


@pytest.mark.parametrize("rules", [dict(rebuyLevels=2, levelMinutes=30), dict(levelMinutes=0)])
def test_leaving_after_the_last_hand_neither_hangs_nor_cuts_it(client, clock, rules):
    """Its appointment is the deal's and not the podium's, and only the podium's
    was looked at: with rebuys the night never closed, without them it closed
    over the hand."""
    room_id, ids = last_hand_with_somebody_out(client, clock, **rules)
    assert leave(client, room_id, ids[1]).status_code == 200
    assert state(client, room_id, ids[0])["room"]["phase"] == "handover"
    clock.advance(main.HANDOVER_MAX_SECONDS + 1)
    assert state(client, room_id, ids[0])["room"]["phase"] == "finished"


def test_buying_back_into_an_empty_table_ends_the_night(client, clock):
    """The winner went home while the table waited for the other one, who then
    bought back in: one stack, nobody left to come, and a table still waiting
    for them — for good, with blinds that never move."""
    room_id, ids = table(client, 2, **{**REBUYS, "levelMinutes": 0})
    start(client, room_id, ids[0])
    over = shove_until_somebody_is_out(client, clock, room_id, ids)
    winner = next(p["id"] for p in over["players"] if p["chips"] > 0)
    out = next(p["id"] for p in over["players"] if p["chips"] == 0)
    clock.advance(main.HANDOVER_MAX_SECONDS + 1)
    state(client, room_id, winner)
    assert leave(client, room_id, winner).status_code == 200
    assert buy(client, room_id, out).status_code == 200
    assert state(client, room_id, out)["room"]["phase"] == "finished"


def test_showing_a_card_does_not_restart_the_ending(client, clock):
    """Waiting for a rebuy with blinds that never move, a card turned over put
    "finishing the night" back up for another twenty seconds."""
    room_id, ids = table(client, 2, **{**REBUYS, "levelMinutes": 0})
    start(client, room_id, ids[0])
    over = shove_until_somebody_is_out(client, clock, room_id, ids)
    winner = next(p["id"] for p in over["players"] if p["chips"] > 0)
    clock.advance(main.HANDOVER_MAX_SECONDS + 1)
    assert state(client, room_id, winner)["room"]["waitingForRebuy"] is True
    assert show(client, room_id, winner, [0]).status_code == 200
    assert load(client, room_id)["finishAt"] is None
    assert state(client, room_id, winner)["room"]["waitingForRebuy"] is True


def test_a_flag_left_by_an_older_server_is_not_a_last_hand(client, clock):
    room_id, ids = table(client, 2, actionSeconds=0)
    start(client, room_id, ids[0])
    room = load(client, room_id)
    room["lastHand"], room["lastHandNumber"] = True, None
    save(client, room)
    assert state(client, room_id, ids[0])["room"]["lastHand"] is False


def test_a_seven_deuce_that_ends_the_night_is_seen_before_the_podium(client, clock):
    room_id, ids = table(client, 2, sevenDeuce=5, actionSeconds=0, levelMinutes=0)
    room = load(client, room_id)
    room["players"][ids[1]]["chips"] = 40
    room["players"][ids[0]]["chips"] = 1960
    save(client, room)
    start(client, room_id, ids[0])
    seat = load(client, room_id)["handPlayerIds"].index(ids[0])
    rig_hand(client, room_id, seat, ["7d", "2s"])
    fold_everyone_but(client, room_id, ids[0])
    assert show(client, room_id, ids[0], [0, 1]).status_code == 200

    view = state(client, room_id, ids[0])
    assert view["sevenDeuceWin"], "the bonus was paid"
    assert view["room"]["phase"] == "handover", "and there is a moment to see it"
    clock.advance(main.HANDOVER_MAX_SECONDS + 1)
    assert state(client, room_id, ids[0])["room"]["phase"] == "finished"


def test_a_blind_that_puts_somebody_all_in_buys_the_run_out_its_time(client, clock):
    """A blind is not an action, so it is not in the log — and the pause was
    read off the log. The board was cut off half dealt."""
    room_id, ids = table(client, 3, actionSeconds=0, levelMinutes=0)
    start(client, room_id, ids[0])
    fold_until_hand_over(client, room_id, ids)
    room = load(client, room_id)
    # The big blind of a three-handed table is two seats past the next button.
    button = main._next_button(room, room["order"])
    big_blind = main._seat_order(button, room["order"])[1]
    other = next(p for p in ids if p != big_blind)
    room["players"][other]["chips"] += room["players"][big_blind]["chips"] - 7
    room["players"][big_blind]["chips"] = 7
    save(client, room)
    start(client, room_id, room["hostId"])
    for _ in range(12):
        view = state(client, room_id, ids[0])
        if view["room"]["phase"] != "hand":
            break
        act(client, room_id, view["actorId"], "call")
    room = load(client, room_id)
    assert not any(e["allIn"] for e in room["actionLog"]), "nobody *said* all in"
    assert main._handover_seconds(room) >= (
        main.HANDOVER_SHOWDOWN_SECONDS + main.HANDOVER_ALL_IN_SECONDS
    )


# --------------------------------------------------------------------------- #
# Another one, same table
# --------------------------------------------------------------------------- #
def finish_by_hand(client, room_id):
    room = load(client, room_id)
    main._finish_tournament(room, by_chips=True)
    save(client, room)


def test_playing_again_opens_on_the_opening_blinds(client, clock):
    """The lobby read last night's final blinds back to the host, and saving
    any other rule from there made them the opening ones."""
    room_id, ids = table(client, 3, levelMinutes=1, actionSeconds=0)
    start(client, room_id, ids[0])
    fold_until_hand_over(client, room_id, ids)
    clock.advance(60 * 5)
    state(client, room_id, ids[0])
    assert state(client, room_id, ids[0])["room"]["bigBlind"] > 10
    finish_by_hand(client, room_id)

    assert again(client, room_id, ids[0]).status_code == 200
    room = state(client, room_id, ids[0])["room"]
    assert (room["smallBlind"], room["bigBlind"]) == (5, 10)
    assert room["bombPot"] is False


def test_a_time_bank_changed_between_tournaments_is_the_one_in_force(client, clock):
    room_id, ids = table(client, 2, timeBankSeconds=60)
    start(client, room_id, ids[0])
    finish_by_hand(client, room_id)
    again(client, room_id, ids[0])
    set_rules(client, room_id, ids[0], timeBankSeconds=0)
    assert {p["timeBank"] for p in state(client, room_id, ids[0])["players"]} == {0}


def test_a_bench_the_clock_imposed_ends_with_the_tournament(client, clock):
    """It cleared the flag that explained the bench and kept the bench, along
    with the strikes — so the next tournament dealt somebody in as absent with
    nothing on screen saying why."""
    room_id, ids = table(client, 3)
    start(client, room_id, ids[0])
    room = load(client, room_id)
    room["players"][ids[1]].update(sittingOut=True, autoSatOut=True, missedTurns=3)
    room["players"][ids[2]].update(sittingOut=True)  # their own choice
    save(client, room)
    finish_by_hand(client, room_id)
    again(client, room_id, ids[0])
    players = load(client, room_id)["players"]
    assert not players[ids[1]]["sittingOut"]
    assert not players[ids[1]].get("missedTurns")
    assert players[ids[2]]["sittingOut"], "stepping away on purpose still stands"


def test_starting_alone_does_not_finish_a_night_that_never_began(client, clock):
    """Two in the lobby, one leaves as the host taps Start: the table went to a
    podium of one and stopped letting anybody in."""
    room_id, ids = table(client, 1)
    refused = start(client, room_id, ids[0])
    assert refused.status_code == 400
    assert state(client, room_id, ids[0])["room"]["phase"] == "lobby"
    join(client, room_id, "Friend")
    assert start(client, room_id, ids[0]).status_code == 200


# --------------------------------------------------------------------------- #
# Whose table it is
# --------------------------------------------------------------------------- #
def test_the_backup_of_a_host_who_left_does_not_open_the_next_hosts_seat(client, clock):
    """Recovery hands over whoever is host *now*: their credential, their seat,
    their cards. Passing the role on has to void the code, as a transfer does."""
    host = create_room(client, actionSeconds=0)
    room_id = host["roomId"]
    guest = join(client, room_id, "Guest")["playerId"]
    join(client, room_id, "Third")
    assert leave(client, room_id, host["playerId"]).status_code == 200
    assert load(client, room_id)["hostId"] == guest

    stolen = client.post(
        f"/api/rooms/{room_id}/host/recover",
        json={"password": "secret", "recoveryCode": host["recoveryCode"]},
    )
    assert stolen.status_code == 403
    assert state(client, room_id, guest)["you"]["id"] == guest


def test_whoever_walks_into_an_empty_lobby_can_start_it(client, clock):
    room_id, ids = table(client, 1)
    leave(client, room_id, ids[0])
    first = join(client, room_id, "First")["playerId"]
    join(client, room_id, "Second")
    assert load(client, room_id)["hostId"] == first
    assert start(client, room_id, first).status_code == 200


# --------------------------------------------------------------------------- #
# A stopped table
# --------------------------------------------------------------------------- #
def test_answering_on_a_stopped_table_is_not_answered_by_the_clock(client, clock):
    """The polls had learned not to fold anybody while the table was stopped;
    the action itself had not, and folded the hand of whoever tapped Call."""
    room_id, ids = table(client, 3, actionSeconds=20, timeBankSeconds=0)
    start(client, room_id, ids[0])
    actor = state(client, room_id, ids[0])["actorId"]
    control(client, room_id, ids[0], "pause")
    clock.advance(600)
    assert act(client, room_id, actor, "call").status_code == 200
    room = load(client, room_id)
    assert room["foldedSeats"] == []
    assert room["actionLog"][-1]["kind"] == "call"


def test_a_stoppage_is_not_charged_to_the_time_bank(client, clock):
    room_id, ids = table(client, 3, actionSeconds=20, timeBankSeconds=60)
    start(client, room_id, ids[0])
    actor = state(client, room_id, ids[0])["actorId"]
    clock.advance(25)
    state(client, room_id, ids[1])  # the bank opens
    clock.advance(10)
    control(client, room_id, ids[0], "pause")
    clock.advance(600)
    assert act(client, room_id, actor, "call").status_code == 200
    assert load(client, room_id)["players"][actor]["timeBank"] == 50


def test_a_stopped_table_publishes_no_countdown(client, clock):
    """Phones counted a stopped clock down to "Folding in 1s", ticking."""
    room_id, ids = table(client, 3, actionSeconds=20)
    start(client, room_id, ids[0])
    control(client, room_id, ids[0], "pause")
    assert state(client, room_id, ids[0])["actionDeadline"] is None
    control(client, room_id, ids[0], "resume")
    assert state(client, room_id, ids[0])["actionDeadline"] is not None


def test_dealing_by_hand_starts_a_stopped_table_again(client, clock):
    """A hand dealt onto a stopped table had no clock under it, and an absent
    player held it up for ever."""
    room_id, ids = table(client, 3, actionSeconds=20)
    start(client, room_id, ids[0])
    fold_until_hand_over(client, room_id, ids)
    control(client, room_id, ids[0], "pause")
    assert start(client, room_id, ids[0]).status_code == 200
    view = state(client, room_id, ids[0])
    assert view["room"]["phase"] == "hand"
    assert view["room"]["paused"] is False
    assert view["actionDeadline"] is not None


def test_a_plan_does_not_outlive_the_turn_it_was_made_for(client, clock):
    """"Call any", armed, then the player acts for themselves before it fires.
    It stayed armed and called the next bet, whatever it was."""
    room_id, ids = table(client, 3, actionSeconds=0, levelMinutes=0)
    start(client, room_id, ids[0])
    first = state(client, room_id, ids[0])["actorId"]
    room = load(client, room_id)
    order = room["handPlayerIds"]
    second = order[(order.index(first) + 1) % 3]
    assert plan(client, room_id, second, "call-any").status_code == 200
    control(client, room_id, ids[0], "pause")  # so no poll fires it first
    assert act(client, room_id, first, "call").status_code == 200
    assert act(client, room_id, second, "call").status_code == 200
    assert not load(client, room_id)["players"][second].get("preAction")


def test_a_poll_that_loses_its_lease_still_gets_a_table(client, clock, monkeypatch):
    room_id, ids = table(client, 2)

    async def lost(room_id, player_id):
        raise main.LockLost("gone")

    monkeypatch.setattr(main, "_tick_under_lock", lost)
    clock.advance(60)
    assert state(client, room_id, ids[0])["room"]["phase"] == "lobby"


@pytest.mark.parametrize("name", ["   ", "\t", "\u200b"])
def test_a_name_has_to_have_something_in_it(client, clock, name):
    room = create_room(client)
    refused = client.post(
        f"/api/rooms/{room['roomId']}/join", json={"name": name, "password": "secret"}
    )
    assert refused.status_code == 422


def test_two_pots_on_one_board_are_not_a_split_pot():
    """Run twice with somebody short: one board, two pots, two winners — and
    nothing shared. The felt called it "Split"."""
    import random

    seen = {True: 0, False: 0}
    for seed in range(400):
        if all(seen.values()):
            break
        random.seed(seed)
        engine = main.poker.create_hand([100, 300, 300], 5, 10, run_it_twice=True)
        while engine.status and engine.actor_index is not None:
            legal = main.poker.legal_actions(engine)
            if legal["canRaise"]:
                main.poker.apply_action(engine, "raise", legal["maxRaise"])
            else:
                main.poker.apply_action(engine, "call")
        for _ in list(main.poker.runout_choosers(engine)):
            main.poker.choose_runout(engine, 2)
        winners = main.poker.pushed_by_board(engine, 3)
        split = main.poker.split_boards(engine)
        assert len(split) == len(winners) == 2
        for who, shared in zip(winners, split):
            if len(who) == 1:
                assert not shared
            else:
                seen[shared] += 1
    assert seen[False], "never saw two pots go two ways"
    assert seen[True], "never saw a chop"
