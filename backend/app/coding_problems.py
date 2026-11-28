"""The coding interview's problems, written for this project.

`statement` is what the candidate sees. `notes` are for the AI interviewer only: the
expected approach, complexity and edge cases, used to nudge and to score. They are
never sent to the browser.
"""

from dataclasses import dataclass

# The practice tree's topics, roughly from basic to advanced. The tree's shape (which
# topic leads to which) is drawn by the frontend; this is the id -> name list it uses.
TOPICS: dict[str, str] = {
    "arrays-hashing": "Arrays & Hashing",
    "two-pointers": "Two Pointers",
    "stack": "Stack",
    "sliding-window": "Sliding Window",
    "binary-search": "Binary Search",
    "linked-list": "Linked List",
    "trees": "Trees",
    "heap": "Heap / Priority Queue",
    "backtracking": "Backtracking",
    "graphs": "Graphs",
    "intervals-greedy": "Intervals & Greedy",
    "dp-1d": "1-D Dynamic Programming",
    "dp-2d": "2-D Dynamic Programming",
}


@dataclass(frozen=True)
class CodingProblem:
    id: str
    title: str
    difficulty: str  # "Easy" | "Medium"
    topic_id: str  # a key of TOPICS
    statement: str
    notes: str

    @property
    def topic(self) -> str:
        return TOPICS[self.topic_id]


PROBLEMS: list[CodingProblem] = [
    CodingProblem(
        id="budget-pair",
        title="Two Items Within Budget",
        difficulty="Easy",
        topic_id="arrays-hashing",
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
        topic_id="two-pointers",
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
        topic_id="linked-list",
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
        topic_id="trees",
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
        topic_id="graphs",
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
        topic_id="dp-1d",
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
    CodingProblem(
        id="matching-brackets",
        title="Do the Brackets Match?",
        difficulty="Easy",
        topic_id="stack",
        statement="""Given a string that may contain the brackets ( ) [ ] { } and other characters, return true if every bracket is closed by the same kind of bracket in the right order, and false otherwise. Other characters are ignored.

Example 1:
  s = "f(a[i]) + {b}"  ->  true

Example 2:
  s = "([)]"  ->  false

Example 3:
  s = "(("  ->  false

Constraints:
- 0 <= len(s) <= 10^4""",
        notes="""Expected: a stack of open brackets; on a closing bracket, the stack must be non-empty
and its top must be the matching opener, which is then popped. The string is balanced if
the stack is empty at the end. O(n) time, O(n) space. A counter per bracket type is a common
wrong idea: it accepts "([)]". Edge cases: empty string (true), a closer first, leftover
openers, non-bracket characters.""",
    ),
    CodingProblem(
        id="longest-unique-run",
        title="Longest Stretch Without Repeats",
        difficulty="Medium",
        topic_id="sliding-window",
        statement="""Given a string, return the length of the longest contiguous stretch of it in which no character appears twice.

Example 1:
  s = "abcabcbb"  ->  3   ("abc")

Example 2:
  s = "bbbb"  ->  1

Example 3:
  s = "pwwkew"  ->  3   ("wke")

Constraints:
- 0 <= len(s) <= 5 * 10^4
- s may contain letters, digits, symbols and spaces.""",
        notes="""Expected: a sliding window with a map from character to its last index (or a set); when
a repeat is seen, move the left edge past the previous occurrence (never backwards). O(n)
time, O(alphabet) space. Checking every substring is O(n^2)-O(n^3) and a fine start. Edge
cases: empty string (0), all the same character, the left edge jumping backwards when an old
index is reused ("abba").""",
    ),
    CodingProblem(
        id="insert-position",
        title="Where Would It Go?",
        difficulty="Easy",
        topic_id="binary-search",
        statement="""Given a list of distinct integers sorted in increasing order and a target, return the index of the target if it is present. If not, return the index where it would be inserted to keep the list sorted. Aim for O(log n) time.

Example 1:
  nums = [1, 3, 5, 6], target = 5  ->  2

Example 2:
  nums = [1, 3, 5, 6], target = 2  ->  1

Example 3:
  nums = [1, 3, 5, 6], target = 7  ->  4

Constraints:
- 0 <= len(nums) <= 10^4""",
        notes="""Expected: binary search for the first index whose value is >= target, with lo = 0 and
hi = len(nums); return lo. O(log n) time, O(1) space. A linear scan is O(n) and a fine first
answer. Watch for: off-by-one in the loop condition or the update (infinite loops), returning
-1 instead of the insert position, empty list (0), target past the end (len(nums)).""",
    ),
    CodingProblem(
        id="closest-points",
        title="The K Closest Delivery Points",
        difficulty="Medium",
        topic_id="heap",
        statement="""A warehouse is at (0, 0). Given a list of delivery points [x, y] and a number k, return the k points closest to the warehouse by straight-line distance, in any order.

Example 1:
  points = [[1, 3], [-2, 2], [5, -1]], k = 1  ->  [[-2, 2]]

Example 2:
  points = [[3, 3], [5, -1], [-2, 4]], k = 2  ->  [[3, 3], [-2, 4]]

Constraints:
- 1 <= k <= len(points) <= 10^4
- Coordinates fit in 32-bit integers.""",
        notes="""Expected: a max-heap of size k keyed by squared distance (no square root needed): push
each point, pop when the heap exceeds k. O(n log k) time, O(k) space. Sorting all points is
O(n log n) and a fine first answer; quickselect is O(n) on average. Edge cases: k equal to
the number of points, ties in distance, using floating-point sqrt unnecessarily.""",
    ),
    CodingProblem(
        id="all-subsets",
        title="Every Possible Team",
        difficulty="Medium",
        topic_id="backtracking",
        statement="""Given a list of distinct people (integers), return every possible team: all subsets, including the empty team and the whole list, in any order.

Example 1:
  people = [1, 2, 3]  ->  [[], [1], [2], [3], [1, 2], [1, 3], [2, 3], [1, 2, 3]]

Example 2:
  people = [7]  ->  [[], [7]]

Constraints:
- 0 <= len(people) <= 10
- All values are different.""",
        notes="""Expected: backtracking where each step decides to include or skip the next element (or
loops over the remaining elements), appending a copy of the current team at each node.
2^n subsets, O(n * 2^n) time and output. Iterative doubling or bitmasks also work. Watch
for: appending the same mutable list instead of a copy, missing the empty set, duplicates
from revisiting earlier elements.""",
    ),
    CodingProblem(
        id="merge-meetings",
        title="Merge Overlapping Meetings",
        difficulty="Medium",
        topic_id="intervals-greedy",
        statement="""Given a list of meetings as [start, end] pairs, merge every set of meetings that overlap and return the merged list sorted by start time. Meetings that only touch (one ends when the next starts) also merge.

Example 1:
  meetings = [[1, 3], [8, 10], [2, 6]]  ->  [[1, 6], [8, 10]]

Example 2:
  meetings = [[1, 4], [4, 5]]  ->  [[1, 5]]

Constraints:
- 0 <= len(meetings) <= 10^4
- start <= end for every meeting.""",
        notes="""Expected: sort by start, then walk once, extending the last merged meeting while the next
one starts at or before its end (end = max(end, next_end)), otherwise starting a new one.
O(n log n) time for the sort, O(n) output. Watch for: not sorting first, using the next
meeting's end instead of the max (a long meeting containing a short one), touching
meetings, empty input.""",
    ),
    CodingProblem(
        id="grid-paths",
        title="Paths Around the Roadblocks",
        difficulty="Medium",
        topic_id="dp-2d",
        statement="""A courier starts at the top-left cell of a grid and must reach the bottom-right cell, moving only right or down. Cells with 1 are roadblocks; cells with 0 are open. Return how many different routes there are.

Example 1:
  grid = [[0, 0, 0],
          [0, 1, 0],
          [0, 0, 0]]  ->  2

Example 2:
  grid = [[0, 1],
          [0, 0]]  ->  1

Constraints:
- 1 <= rows, columns <= 100
- The answer fits in a 64-bit integer; the start or the end may be a roadblock (answer 0).""",
        notes="""Expected: DP where ways[r][c] = 0 for a roadblock, else ways[r-1][c] + ways[r][c-1],
with ways[0][0] = 1 if open. O(rows * cols) time; O(cols) space with a single row.
Recursion without memoization is exponential. Watch for: the first row/column after a
roadblock (all zero beyond it), a blocked start or end, 1x1 grids.""",
    ),
]

BY_ID = {p.id: p for p in PROBLEMS}
