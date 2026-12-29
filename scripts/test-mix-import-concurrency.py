"""Run against a scratch database, never a hosted one: this writes rows.

Build one with `PGTAP_KEEP=1 ./scripts/pgtap.sh`, which prints the name it kept,
then pass that database's URL here.

Each race is two connections: the first holds its transaction open after its
call, and the second makes its own call meanwhile. So the overlap happens every
time rather than now and then.
"""
import argparse
import json
import subprocess
import time
import uuid

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--database-url", required=True)
args = parser.parse_args()
# The guard is the point of the flag. A hosted Supabase URL reaches production,
# and every statement below inserts.
if "supabase.co" in args.database_url or "supabase.com" in args.database_url:
    parser.error("Refusing a hosted Supabase URL. Use a scratch database.")
command = ["psql", args.database_url, "-XAtq", "-v", "ON_ERROR_STOP=1"]
host, friend, bowl, home = (str(uuid.uuid4()) for _ in range(4))


def sql(statement):
    done = subprocess.run(command, input=statement, text=True, capture_output=True, timeout=30)
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


def as_user(user):
    claims = json.dumps({"sub": user, "role": "authenticated"})
    return f"set role authenticated; set request.jwt.claims = '{claims}'; "


def overlap(first, second):
    """Runs `second` while the transaction that ran `first` is still open."""
    holder = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    # psql prints this only once `first` has run, so the second call never
    # starts early; the pause then gives it time to meet the open transaction.
    holder.stdin.write(f"begin; {first};\n\\echo held\n")
    holder.stdin.flush()
    while True:
        line = holder.stdout.readline()
        assert line, holder.stderr.read()
        if line.strip() == "held":
            break
    other = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    other.stdin.write(second + ";\n")
    other.stdin.close()
    time.sleep(1)
    holder.stdin.write("commit;\n")
    holder.stdin.close()
    assert holder.wait(timeout=30) == 0, holder.stderr.read()
    assert other.wait(timeout=30) == 0, other.stderr.read()


def save(user, batch, entries):
    return as_user(user) + f"select public.import_my_watch_events('{batch}', '{json.dumps(entries)}'::jsonb)"


def count(user, title):
    return int(sql(f"select count(*) from public.user_watch_events where user_id = '{user}' and title = '{title}'"))


try:
    sql(
        f"insert into auth.users(id,email) values ('{host}','race-{host}@example.com'), ('{friend}','race-{friend}@example.com'); "
        f"insert into public.profiles(id,email) values ('{host}','race-{host}@example.com'), ('{friend}','race-{friend}@example.com'); "
        f"insert into public.bowls(id,name,owner_id,kind) values ('{bowl}','Race','{host}','movies'), ('{home}','Home','{friend}','movies'); "
        f"insert into public.bowl_members(bowl_id,user_id) values ('{bowl}','{host}'), ('{home}','{friend}'); "
        f"insert into public.bowl_movies(bowl_id,added_by,tmdb_id,title) values ('{home}','{friend}',2911,'Race Dune');"
    )

    batch = uuid.uuid4()
    entries = [
        {"title": "Race Heat", "watched_on": "2026-01-02", "tmdb_id": 949},
        {"title": "Race shorts", "watched_on": "2026-01-02"},
    ]
    overlap(save(host, batch, entries), save(host, batch, entries))
    assert (count(host, "Race Heat"), count(host, "Race shorts")) == (1, 1)
    print("PASS a batch sent again while its first try runs saves each movie once")

    entries = [{"title": "Race Alien", "watched_on": "2026-01-03", "tmdb_id": 348}]
    overlap(save(host, uuid.uuid4(), entries), save(host, uuid.uuid4(), entries))
    assert count(host, "Race Alien") == 1, count(host, "Race Alien")
    print("PASS two imports of the same movie and day save it once")

    entries = [{"title": "Race Jaws", "watched_on": "2026-01-04", "tmdb_id": 578}]
    batch = uuid.uuid4()
    overlap(save(host, batch, entries), as_user(host) + f"select public.undo_my_watch_import('{batch}')")
    assert count(host, "Race Jaws") == 0, count(host, "Race Jaws")
    print("PASS undo waits for a batch still being saved and takes it out too")

    token = sql(as_user(host) + f"select token from public.get_bowl_mix_link('{bowl}')")
    sql(as_user(friend) + f"select public.join_bowl_mix('{token}', array['{home}']::uuid[])")
    copy = sql(f"select id from public.bowl_movies where bowl_id = '{bowl}' and mix_guest_id = '{friend}'")
    overlap(
        as_user(host) + f"select public.draw_bowl_movie('{copy}', 'UTC')",
        as_user(friend) + f"select public.leave_bowl_mix('{bowl}')",
    )
    assert sql(f"select count(*) from public.bowl_mix_guests where bowl_id = '{bowl}'") == "0"
    sql(as_user(host) + f"select public.settle_bowl_mix_draw('{copy}', '{{}}')")
    assert count(friend, "Race Dune") == 1, count(friend, "Race Dune")
    print("PASS a friend leaving as their movie is drawn still gets it in their history")
finally:
    sql(
        f"delete from public.user_watch_events where user_id in ('{host}','{friend}'); "
        f"delete from public.bowl_draw_events where bowl_id in ('{bowl}','{home}'); "
        f"delete from public.bowls where id in ('{bowl}','{home}'); "
        f"delete from auth.users where id in ('{host}','{friend}');"
    )
