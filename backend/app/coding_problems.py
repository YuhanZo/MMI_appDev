"""The coding interview's problems, written for this project.

`statement` is what the candidate sees. `notes` are for the AI interviewer only: the
expected approach, complexity and edge cases, used to nudge and to score. They are
never sent to the browser.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class CodingProblem:
    id: str
    title: str
    difficulty: str  # "Easy" | "Medium"
    topic: str
    statement: str
    notes: str


PROBLEMS: list[CodingProblem] = [
    CodingProblem(
        id="budget-pair",
        title="Two Items Within Budget",
        difficulty="Easy",
        topic="Arrays & Hashing",
        statement="""You are given a list of item prices (integers) and a budget. Return the indices of two different items whose prices add up to exactly the budget. You may assume there is at most one such pair; return an empty list if there is none.

Example 1:
  prices = [8, 3, 11, 5], budget = 13  ->  [0, 3]   (8 + 5)

Example 2:
  prices = [4, 4], budget = 8  ->  [0, 1]

Example 3:
  prices = [1, 2, 3], budget = 10  ->  []

Constraints:
- 0 <= len(prices) <= 10^5
- Prices may be zero or negative.""",
        notes="""Expected: one pass with a hash map from price to index; for each price check whether
budget - price was seen. O(n) time, O(n) space. Brute force O(n^2) is a fine starting point
to improve on. Edge cases: duplicates (4, 4), the same index used twice, empty list,
negative prices. Sorting + two pointers works but loses the original indices unless they
are kept.""",
    ),
    CodingProblem(
        id="sorted-squares",
        title="Squares of a Sorted List",
        difficulty="Easy",
        topic="Two Pointers",
        statement="""Given a list of integers sorted in non-decreasing order, return a list of the squares of each number, also sorted in non-decreasing order.

Example 1:
  nums = [-4, -1, 0, 3, 10]  ->  [0, 1, 9, 16, 100]

Example 2:
  nums = [-7, -3, 2, 3, 11]  ->  [4, 9, 9, 49, 121]

Constraints:
- 1 <= len(nums) <= 10^4
- Try to do better than squaring and sorting.""",
        notes="""Expected: two pointers at both ends; the larger absolute value goes to the end of the
result, filling it from the back. O(n) time, O(n) for the output. Squaring then sorting is
O(n log n) and a good first answer. Edge cases: all negative, all positive, a single
element, duplicates.""",
    ),
    CodingProblem(
        id="list-loop",
        title="Find a Loop in a Linked List",
        difficulty="Easy",
        topic="Linked List",
        statement="""Given the head of a singly linked list, return true if following `next` pointers ever revisits a node (the list has a loop), and false if it reaches the end.

Example 1:
  1 -> 2 -> 3 -> 4 -> (back to 2)  ->  true

Example 2:
  1 -> 2 -> null  ->  false

Example 3:
  head = null  ->  false

Constraints:
- The list has up to 10^4 nodes.
- Follow-up: can you use O(1) extra memory?""",
        notes="""Expected: a set of visited nodes (O(n) space) first, then Floyd's slow/fast pointers for
O(1) space; O(n) time either way. Watch for: comparing node values instead of node
identity, null checks on fast and fast.next, empty list and one-node lists (with and
without a self-loop).""",
    ),
    CodingProblem(
        id="level-averages",
        title="Average of Each Tree Level",
        difficulty="Easy",
        topic="Trees",
        statement="""Given the root of a binary tree, return the average value of the nodes on each level, from the top level down.

Example 1:
        3
       / \\
      9   20
         /  \\
        15   7
  ->  [3.0, 14.5, 11.0]

Example 2:
  root = null  ->  []

Constraints:
- Up to 10^4 nodes; values fit in 32-bit integers (sums may not).""",
        notes="""Expected: breadth-first search with a queue, processing one level at a time (record the
queue size before the level). O(n) time, O(width) space. DFS passing depth with per-level
sum and count also works. Edge cases: empty tree, a skewed tree, integer overflow when
summing in languages with fixed-size ints.""",
    ),
    CodingProblem(
        id="grid-shortest-path",
        title="Shortest Path Through a Grid",
        difficulty="Medium",
        topic="Graphs",
        statement="""You are given a grid of 0s (open) and 1s (walls). Starting at the top-left cell, return the fewest moves needed to reach the bottom-right cell, moving up, down, left or right through open cells. Return -1 if it can't be reached.

Example 1:
  grid = [[0, 0, 0],
          [1, 1, 0],
          [0, 0, 0]]  ->  4

Example 2:
  grid = [[0, 1],
          [1, 0]]  ->  -1

Constraints:
- 1 <= rows, columns <= 200
- The start or the end may itself be a wall.""",
        notes="""Expected: BFS from the start, marking cells visited when they are enqueued; the first
time the end is dequeued gives the answer. O(rows * cols) time and space. DFS does not give
shortest paths. Edge cases: 1x1 grid (answer 0), start or end blocked, marking visited on
dequeue instead of enqueue (duplicates in the queue), bounds checks.""",
    ),
    CodingProblem(
        id="fewest-coins",
        title="Fewest Coins for an Amount",
        difficulty="Medium",
        topic="Dynamic Programming",
        statement="""Given coin values (unlimited coins of each) and an amount, return the fewest coins that add up to the amount, or -1 if the amount can't be made.

Example 1:
  coins = [1, 4, 5], amount = 8  ->  2   (4 + 4)

Example 2:
  coins = [3], amount = 5  ->  -1

Example 3:
  coins = [2, 7], amount = 0  ->  0

Constraints:
- 1 <= len(coins) <= 12
- 0 <= amount <= 10^4""",
        notes="""Expected: bottom-up DP where best[a] = 1 + min(best[a - c]) over coins c <= a, with
best[0] = 0 and "infinity" for unreachable amounts. O(amount * len(coins)) time,
O(amount) space. Greedy (largest coin first) is wrong: [1, 4, 5] with 8 gives 4 coins.
Top-down recursion with memoization is fine too. Edge cases: amount 0, unreachable amounts,
returning infinity instead of -1.""",
    ),
]

BY_ID = {p.id: p for p in PROBLEMS}
