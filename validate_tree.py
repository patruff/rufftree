"""Read-only structural checks for Rufftree. No network access or external packages."""

import argparse
import json
import sys
from graphlib import CycleError, TopologicalSorter
from pathlib import Path


INVERSE = {
    "parentIds": "childrenIds",
    "grandchildIds": "grandparentIds",
    "grandparentIds": "grandchildIds",
    "childrenIds": "parentIds",
    "siblingIds": "siblingIds",
    "spouseId": "spouseId",
}


def unique_keys(pairs):
    """Prevent silent data loss when a JSON object repeats a person ID or field."""
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"Duplicate JSON key {key!r}")
        obj[key] = value
    return obj


def validate(data):
    """Return all link errors and the first nontrivial ancestry cycle, if present."""
    if not isinstance(data, dict) or not isinstance(data.get("family"), dict):
        return ["Expected a family object"]
    family = data["family"]
    people = family.get("people")
    if not isinstance(people, dict) or not people:
        return ["Expected a nonempty family.people object keyed by ID"]

    errors = []
    start = family.get("startPerson")
    if not isinstance(start, str) or start not in people:
        errors.append(f"family.startPerson references an unknown ID {start!r}")

    links = {key: {field: set() for field in INVERSE} for key in people}
    ancestry = TopologicalSorter()
    for key, record in people.items():
        if not key or key.strip() != key:
            errors.append(f"Invalid person key {key!r}")
        if not isinstance(record, dict):
            errors.append(f"Expected an object for {key!r}")
            continue
        if record.get("id") != key:
            errors.append(f"{key}.id must match its key, got {record.get('id')!r}")
        for field, targets in links[key].items():
            if field == "spouseId":
                spouse = record.get(field)
                extra = record.get("additionalSpouseIds", [])
                if not isinstance(extra, list):
                    errors.append(f"{key}.additionalSpouseIds must be a list")
                    extra = []
                values = ([] if spouse is None else [spouse]) + extra
            else:
                values = record.get(field, [])
                if not isinstance(values, list):
                    errors.append(f"{key}.{field} must be a list of IDs")
                    continue
            for other in values:
                if not isinstance(other, str) or other not in people:
                    errors.append(f"{key}.{field} references an unknown ID {other!r}")
                elif other == key:
                    errors.append(f"{key}.{field} contains a self-link")
                elif other in targets:
                    errors.append(f"{key}.{field} repeats {other!r}")
                else:
                    targets.add(other)
                    # Include both directions of data entry, even for unmatched links.
                    if field in ("parentIds", "grandparentIds"):
                        ancestry.add(key, other)
                    elif field in ("childrenIds", "grandchildIds"):
                        ancestry.add(other, key)

    for key, fields in links.items():
        for x in (fields["grandparentIds"] | fields["grandchildIds"]) & (fields["parentIds"] | fields["childrenIds"] | fields["siblingIds"] | fields["spouseId"]):
            errors.append(f"{key} has conflicting grandparent or grandchild links to {x}")
        for x in fields["siblingIds"] & (fields["parentIds"] | fields["childrenIds"]):
            errors.append(f"{key} is both sibling and parent/child of {x}")
        for x in fields["spouseId"] & (fields["parentIds"] | fields["childrenIds"] | fields["siblingIds"]):
            errors.append(f"{key} is both spouse and sibling/parent/child of {x}")
        for field, targets in fields.items():
            inverse = INVERSE[field]
            for other in sorted(targets):
                if key not in links[other][inverse]:
                    errors.append(f"{key}.{field} lists {other} without a matching {other}.{inverse}")
    try:
        ancestry.prepare()
    except CycleError as exc:
        errors.append("Ancestry cycle: " + " -> ".join(exc.args[1]))
    return errors


def first_cousins(people, person_id="patrick"):
    """Find children of a parent's siblings, including shared-parent sibling links."""
    def siblings(key):
        result = set(people[key].get("siblingIds", []))
        for parent in people[key].get("parentIds", []):
            result.update(people[parent].get("childrenIds", []))
        result.discard(key)
        return result

    cousins = set()
    for parent in people[person_id].get("parentIds", []):
        for relative in siblings(parent):
            cousins.update(people[relative].get("childrenIds", []))
    return sorted(cousins - siblings(person_id) - {person_id})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", nargs="?", type=Path, default=Path("family_tree.json"))
    parser.add_argument("--cousins", action="store_true",
                        help="List Patrick's first cousins by ID after validation succeeds")
    args = parser.parse_args()
    try:
        with args.path.open(encoding="utf-8-sig") as source:
            data = json.load(source, object_pairs_hook=unique_keys)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    errors = validate(data)
    if errors:
        for error in errors:
            print(error, file=sys.stderr)
        print(f"Validation failed with {len(errors)} error(s).", file=sys.stderr)
        return 1
    people = data["family"]["people"]
    print(f"Passed structural checks for {len(people)} people.")
    if args.cousins:
        if "patrick" not in people:
            parser.error("--cousins requires a person with ID 'patrick'")
        cousins = first_cousins(people)
        print(f"Patrick's first cousins ({len(cousins)}): {', '.join(cousins)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
