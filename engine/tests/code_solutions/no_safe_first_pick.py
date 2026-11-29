# Reference solution of the challenge "no-safe-first-pick".
# It runs the card's own starting code (everything above "# Your turn"), then solves from its shots.
from atommap.code import item_code

exec(item_code("no-safe-first-pick").split("# Your turn")[0])

# Start from the shots, then fix the set by hand. A shot is a good first guess: its lit atoms
# are almost never neighbours. Keep the shots that really have no two neighbours, add atoms
# while any can be added, and swap one pick for two while that makes the set bigger.
edges = {tuple(sorted(e)) for e in challenge.edges}


def valid(chosen):
    return all((a, b) not in edges for a in chosen for b in chosen if a < b)


def improve(chosen):
    chosen = sorted(chosen)
    grown = True
    while grown:
        grown = False
        for v in range(n):
            if v not in chosen and valid(chosen + [v]):
                chosen = sorted(chosen + [v])
                grown = True
        for gone in list(chosen):
            rest = [p for p in chosen if p != gone]
            for a in range(n):
                for b in range(a + 1, n):
                    if a not in chosen and b not in chosen and valid(rest + [a, b]):
                        chosen = sorted(rest + [a, b])
                        grown = True
                        break
                if grown:
                    break
            if grown:
                break
    return chosen


starts = [s for s in sets if valid(s)]
picks = max((improve(s) for s in starts), key=len)
print("my picks:", picks)
assert submit(picks)
