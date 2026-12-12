"""Audit the road index transcribed from data/sterling.png."""
from collections import Counter

INDEX = {
    "Inner radial": "A1-A20 A32-A33",
    "Outer radial": "B1-B26 B87-B88 C1-C2",
    "Main drive": "B73-B77 C124",
    "02": "C98-C103 C120-C121",
    "03": "B68-B72",
    "05": "B78-B82",
    "06": "C104-C110 C117-C119",
    "07": "B61-B67 B83-B84 C111-C116",
    "08": "B51-B60 B85-B86 C122-C123",
    "11": "C3-C20",
    "12": "C21-C34",
    "13": "B27-B32 C35-C40",
    "14": "B33-B44",
    "15": "B45-B50 C41-C47",
    "16": "C48-C63",
    "17": "C64-C85",
    "18": "A21-A31 C86-C97 D1",
}

if __name__ == "__main__":
    villas = Counter()
    for road, ranges in INDEX.items():
        for interval in ranges.split():
            start, _, end = interval.partition("-")
            end = end or start
            villas.update(f"{start[0]}{number}" for number in range(int(start[1:]), int(end[1:]) + 1))
    expected = {f"{kind}{n}" for kind, size in zip("ABCD", (33, 88, 124, 1)) for n in range(1, size + 1)}
    assert set(villas) == expected and all(count == 1 for count in villas.values())
    print(f"{len(villas)} unique villas assigned to {len(INDEX)} road labels")
    print(sorted(Counter(villa[0] for villa in villas).items()))
