#!/usr/bin/env python3
"""Find the center of a UIAutomator node whose text or content-desc matches."""

from __future__ import annotations

import sys
import xml.etree.ElementTree as ET


def parse_bounds(raw: str) -> tuple[int, int, int, int] | None:
    raw = (raw or "").strip()
    if not raw.startswith("[") or "][" not in raw:
        return None
    try:
        left_top, right_bottom = raw.split("][")
        left, top = left_top[1:].split(",")
        right, bottom = right_bottom[:-1].split(",")
        return int(left), int(top), int(right), int(bottom)
    except ValueError:
        return None


def node_labels(node: ET.Element) -> list[str]:
    values = [
        node.attrib.get("text", ""),
        node.attrib.get("content-desc", ""),
        node.attrib.get("resource-id", ""),
    ]
    return [value for value in values if value]


def matches(node: ET.Element, needle: str, exact: bool = False) -> bool:
    needle_l = needle.lower()
    labels = [label.lower() for label in node_labels(node)]
    if exact:
        return any(needle_l == label for label in labels)
    return any(needle_l in label for label in labels)


def clickable_bounds(node: ET.Element, parents: dict[ET.Element, ET.Element]) -> tuple[int, int, int, int] | None:
    current: ET.Element | None = node
    fallback = parse_bounds(node.attrib.get("bounds", ""))
    while current is not None:
        bounds = parse_bounds(current.attrib.get("bounds", ""))
        if bounds and current.attrib.get("clickable") == "true":
            return bounds
        if bounds:
            fallback = bounds
        current = parents.get(current)
    return fallback


def main() -> int:
    if len(sys.argv) < 3:
        print("usage: find-ui-tap.py <xml> <label> [label...]", file=sys.stderr)
        return 2

    exact = False
    args = sys.argv[1:]
    if args and args[0] == "--exact":
        exact = True
        args = args[1:]
    if len(args) < 2:
        print("usage: find-ui-tap.py [--exact] <xml> <label> [label...]", file=sys.stderr)
        return 2

    xml_path = args[0]
    needles = args[1:]
    tree = ET.parse(xml_path)
    root = tree.getroot()
    parents = {child: parent for parent in root.iter() for child in parent}

    for needle in needles:
        for node in root.iter():
            if not matches(node, needle, exact):
                continue
            bounds = clickable_bounds(node, parents)
            if not bounds:
                continue
            left, top, right, bottom = bounds
            if right <= left or bottom <= top:
                continue
            x = (left + right) // 2
            y = (top + bottom) // 2
            print(f"{x} {y} {needle}")
            return 0

    print("NO_MATCH", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
