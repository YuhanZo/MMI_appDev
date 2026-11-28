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
    difficulty: str  # "Easy" | "Medium" | "Hard"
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
    # --- Arrays & Hashing ---
    CodingProblem(
        id="repeated-orders",
        title="Was Any Order Placed Twice?",
        difficulty="Easy",
        topic_id="arrays-hashing",
        statement="""Given a list of order numbers, return true if any order number appears more than once, and false if every one is different.

Example 1:
  orders = [104, 230, 517, 230]  ->  true

Example 2:
  orders = [1, 2, 3, 4]  ->  false

Example 3:
  orders = []  ->  false

Constraints:
- 0 <= len(orders) <= 10^5""",
        notes="""Expected: a set of numbers seen so far; return true on the first repeat. O(n) time,
O(n) space. Sorting and comparing neighbours is O(n log n) with O(1) extra space and is a
fair trade-off to discuss; comparing every pair is O(n^2). Edge cases: empty list, one
element, the repeat at the very end.""",
    ),
    CodingProblem(
        id="anagram-groups",
        title="Group the Scrambled Words",
        difficulty="Medium",
        topic_id="arrays-hashing",
        statement="""Given a list of lowercase words, group together the words that are anagrams of each other (they use exactly the same letters, the same number of times). Return the groups in any order; the words inside a group may be in any order too.

Example 1:
  words = ["listen", "google", "silent", "enlist", "gogole"]
    ->  [["listen", "silent", "enlist"], ["google", "gogole"]]

Example 2:
  words = ["a"]  ->  [["a"]]

Example 3:
  words = ["", ""]  ->  [["", ""]]

Constraints:
- 1 <= len(words) <= 10^4
- 0 <= len(word) <= 100, lowercase English letters only""",
        notes="""Expected: a hash map from a canonical key to its group; the key is the sorted word
(O(k log k) per word) or a 26-count tuple (O(k)). Total O(n * k log k) or O(n * k). Comparing
every pair of words is O(n^2 * k). Watch for: using a list (unhashable) as the key, empty
strings, words that are equal (they still belong together).""",
    ),
    # --- Two Pointers ---
    CodingProblem(
        id="readable-palindrome",
        title="Same Both Ways?",
        difficulty="Easy",
        topic_id="two-pointers",
        statement="""Given a sentence, return true if it reads the same forwards and backwards when you ignore everything except letters and digits, and ignore upper and lower case.

Example 1:
  s = "Was it a car or a cat I saw?"  ->  true

Example 2:
  s = "Hello, world"  ->  false

Example 3:
  s = "  ,.  "  ->  true   (nothing left to compare)

Constraints:
- 0 <= len(s) <= 2 * 10^5""",
        notes="""Expected: two pointers from both ends that skip non-alphanumeric characters and compare
lower-cased characters, meeting in the middle. O(n) time, O(1) extra space. Building a
cleaned copy and comparing it with its reverse is O(n) space and a fine first answer. Edge
cases: empty or punctuation-only strings (true), digits, mixed case, pointers crossing while
skipping.""",
    ),
    CodingProblem(
        id="widest-tank",
        title="The Biggest Water Tank",
        difficulty="Medium",
        topic_id="two-pointers",
        statement="""A row of vertical boards stands at positions 0, 1, 2, ... with the given heights. Pick two boards to be the walls of a tank: it holds (distance between them) x (height of the shorter one) units of water. Return the most water a tank can hold.

Example 1:
  heights = [3, 9, 4, 7, 2, 8, 5]  ->  32   (boards 1 and 5: 4 apart x height 8)

Example 2:
  heights = [1, 1]  ->  1

Constraints:
- 2 <= len(heights) <= 10^5
- 0 <= heights[i] <= 10^4""",
        notes="""Expected: two pointers at both ends; compute the area, then move the pointer at the
shorter board inward (moving the taller one can't help, since the width only shrinks and
the shorter board still limits the height). O(n) time, O(1) space. Checking every pair is
O(n^2). The key discussion is why moving the shorter side is safe. Edge cases: equal
heights, zero heights, two boards.""",
    ),
    # --- Stack ---
    CodingProblem(
        id="postfix-calculator",
        title="A Calculator Without Brackets",
        difficulty="Medium",
        topic_id="stack",
        statement="""Evaluate an arithmetic expression written in postfix order (each operator comes after its two operands), given as a list of tokens. Operators are +, -, * and /; division truncates toward zero. The expression is always valid.

Example 1:
  tokens = ["3", "4", "+", "2", "*"]  ->  14   ((3 + 4) * 2)

Example 2:
  tokens = ["4", "13", "5", "/", "+"]  ->  6   (4 + 13 / 5, truncated)

Example 3:
  tokens = ["7", "-2", "/"]  ->  -3

Constraints:
- 1 <= len(tokens) <= 10^4
- Numbers may be negative; intermediate results fit in 32-bit integers.""",
        notes="""Expected: a stack of numbers; on an operator pop the right operand first, then the left,
apply, and push the result. The answer is the one value left. O(n) time and space. Watch
for: operand order for - and /, truncation toward zero (Python's // floors: use int(a / b)),
recognising negative numbers like "-11" as numbers, not operators.""",
    ),
    CodingProblem(
        id="days-until-warmer",
        title="How Long Until It's Warmer?",
        difficulty="Medium",
        topic_id="stack",
        statement="""Given daily temperatures, return a list where entry i is how many days you have to wait after day i for a warmer day. If no warmer day comes, the entry is 0.

Example 1:
  temps = [65, 63, 68, 64, 66, 70, 69]  ->  [2, 1, 3, 1, 1, 0, 0]

Example 2:
  temps = [30, 40, 50, 60]  ->  [1, 1, 1, 0]

Example 3:
  temps = [60, 50, 40]  ->  [0, 0, 0]

Constraints:
- 1 <= len(temps) <= 10^5""",
        notes="""Expected: a monotonic stack of indices whose warmer day hasn't come yet (temperatures
decreasing from bottom to top); for each new day, pop every colder index and set its answer
to the gap. Each index is pushed and popped once: O(n) time, O(n) space. Checking forward
from every day is O(n^2). Watch for: equal temperatures are not warmer, storing
temperatures instead of indices, days left on the stack (answer 0).""",
    ),
    # --- Sliding Window ---
    CodingProblem(
        id="best-week-average",
        title="The Best Stretch of Sales",
        difficulty="Easy",
        topic_id="sliding-window",
        statement="""Given daily sales figures and a number k, return the highest average of any k consecutive days.

Example 1:
  sales = [4, -2, 7, 10, -6, 3], k = 3  ->  5.0   ((-2 + 7 + 10) / 3)

Example 2:
  sales = [5], k = 1  ->  5.0

Constraints:
- 1 <= k <= len(sales) <= 10^5
- Sales may be negative.""",
        notes="""Expected: a fixed-size sliding window: sum the first k, then add the entering value
and subtract the leaving one, tracking the best sum; divide once at the end. O(n) time,
O(1) space. Recomputing each window is O(n * k). Watch for: initialising the best with 0
(wrong when all sums are negative), off-by-one at the window edges, integer division.""",
    ),
    CodingProblem(
        id="shortest-covering-window",
        title="The Shortest Window With Every Letter",
        difficulty="Hard",
        topic_id="sliding-window",
        statement="""Given a text s and a pattern t, return the shortest contiguous part of s that contains every character of t, including repeats (if t has two "a"s, the part needs at least two). Return "" if there is none. If several are equally short, return the leftmost.

Example 1:
  s = "XBYAZCBA", t = "ABC"  ->  "CBA"

Example 2:
  s = "aa", t = "aa"  ->  "aa"

Example 3:
  s = "a", t = "b"  ->  ""

Constraints:
- 1 <= len(s), len(t) <= 10^5
- Upper- and lowercase letters are different characters.""",
        notes="""Expected: a variable sliding window with a count of what t needs and how many of its
characters are currently satisfied; grow the right edge until everything is covered, then
shrink the left edge while it stays covered, recording the best window. O(len(s) + len(t))
time, O(alphabet) space. Watch for: repeated characters in t, updating the "satisfied"
count only when a character's count crosses its requirement, returning "" when nothing
covers, ties (leftmost).""",
    ),
    # --- Binary Search ---
    CodingProblem(
        id="rotated-search",
        title="Find It in a Rotated List",
        difficulty="Medium",
        topic_id="binary-search",
        statement="""A list of distinct integers was sorted in increasing order and then rotated: some prefix was moved to the end (for example [1, 2, 3, 4, 5] could become [4, 5, 1, 2, 3]). Given the rotated list and a target, return the target's index, or -1 if it isn't there. Aim for O(log n) time.

Example 1:
  nums = [15, 18, 22, 3, 6, 9, 11], target = 6  ->  4

Example 2:
  nums = [15, 18, 22, 3, 6, 9, 11], target = 10  ->  -1

Example 3:
  nums = [1], target = 1  ->  0

Constraints:
- 1 <= len(nums) <= 5000
- The list may not be rotated at all.""",
        notes="""Expected: binary search where, at each step, one half (lo..mid or mid..hi) is sorted;
check whether the target lies within the sorted half's range and keep that half, otherwise
the other. O(log n) time, O(1) space. Alternatives: find the rotation point first, then
binary search the right part. A linear scan is O(n). Watch for: <= vs < in the sorted-half
check, a list that isn't rotated, one or two elements.""",
    ),
    CodingProblem(
        id="ship-capacity",
        title="The Smallest Truck That Makes It",
        difficulty="Medium",
        topic_id="binary-search",
        statement="""Packages must be shipped in the given order, one truck load per day; a day's load is a run of consecutive packages whose total weight is at most the truck's capacity. Return the smallest capacity that ships every package within the given number of days.

Example 1:
  weights = [4, 8, 2, 6, 5, 3, 7], days = 3  ->  13   ([4, 8], [2, 6, 5], [3, 7])

Example 2:
  weights = [5, 5, 5, 5], days = 2  ->  10

Example 3:
  weights = [9, 1, 1, 1], days = 2  ->  9

Constraints:
- 1 <= days <= len(weights) <= 5 * 10^4
- 1 <= weights[i] <= 500""",
        notes="""Expected: binary search on the answer between max(weights) and sum(weights); for a
capacity, count the days needed greedily (start a new day when the next package doesn't
fit) and keep the smallest capacity that needs at most `days`. O(n log(sum)) time, O(1)
space. Watch for: a lower bound below max(weights) (a package could never fit), the
monotonic "feasible" check, off-by-one when narrowing the range.""",
    ),
    # --- Linked List ---
    CodingProblem(
        id="reverse-list",
        title="Turn a Linked List Around",
        difficulty="Easy",
        topic_id="linked-list",
        statement="""Given the head of a singly linked list, reverse it in place and return the new head.

Example 1:
  1 -> 2 -> 3 -> 4 -> null  ->  4 -> 3 -> 2 -> 1 -> null

Example 2:
  1 -> null  ->  1 -> null

Example 3:
  head = null  ->  null

Constraints:
- The list has up to 5000 nodes.
- Follow-up: can you do it both iteratively and recursively?""",
        notes="""Expected: iterate with prev = None and cur = head, saving cur.next before pointing
cur.next at prev; return prev. O(n) time, O(1) space. The recursive version is O(n) stack
space. Watch for: losing the rest of the list by not saving next first, returning the old
head, leaving the old head's next pointing forward (a cycle), empty list.""",
    ),
    CodingProblem(
        id="merge-sorted-lists",
        title="Merge Two Sorted Queues",
        difficulty="Easy",
        topic_id="linked-list",
        statement="""Two linked lists are each sorted in non-decreasing order. Merge them into one sorted linked list by relinking their nodes, and return its head.

Example 1:
  1 -> 3 -> 5,  2 -> 4 -> 6  ->  1 -> 2 -> 3 -> 4 -> 5 -> 6

Example 2:
  null,  0 -> 7  ->  0 -> 7

Example 3:
  2 -> 2,  2  ->  2 -> 2 -> 2

Constraints:
- Each list has up to 50 nodes.""",
        notes="""Expected: a dummy head and a tail pointer; repeatedly attach the smaller front node,
then attach whatever remains of the other list. O(n + m) time, O(1) extra space. Recursion
also works with O(n + m) stack. Watch for: forgetting the remaining tail, losing nodes by
not advancing, one or both lists empty, equal values.""",
    ),
    # --- Trees ---
    CodingProblem(
        id="tree-depth",
        title="How Deep Is the Tree?",
        difficulty="Easy",
        topic_id="trees",
        statement="""Given the root of a binary tree, return its depth: the number of nodes on the longest path from the root down to a leaf.

Example 1:
          1
         / \\
        2   3
       /
      4
     /
    7
  ->  4   (1, 2, 4, 7)

Example 2:
  1 with only a right child 2  ->  2

Example 3:
  root = null  ->  0

Constraints:
- Up to 10^4 nodes.""",
        notes="""Expected: recursion, depth(node) = 0 for None else 1 + max(depth(left),
depth(right)); or BFS counting levels. O(n) time; O(h) stack for recursion (O(n) for a
skewed tree), O(width) for BFS. Watch for: counting edges instead of nodes, recursion depth
limits on a 10^4-node skewed tree (mention the iterative version), empty tree.""",
    ),
    CodingProblem(
        id="valid-search-tree",
        title="Is It a Proper Search Tree?",
        difficulty="Medium",
        topic_id="trees",
        statement="""Given the root of a binary tree, return true if it is a valid binary search tree: for every node, all values in its left subtree are smaller than it and all values in its right subtree are larger. Duplicate values are not allowed.

Example 1:
        8
       / \\
      3   10
     / \\
    1   6
  ->  true

Example 2:
        8
       / \\
      3   10
         /  \\
        6    12
  ->  false   (6 is in 8's right subtree but smaller than 8)

Constraints:
- Up to 10^4 nodes; values fit in 32-bit integers.""",
        notes="""Expected: recursion passing an allowed (low, high) range down the tree, or an in-order
traversal checking that values strictly increase. O(n) time, O(h) space. The classic bug is
only comparing each node with its direct children, which accepts Example 2. Watch for:
duplicates (invalid), using fixed sentinels that collide with extreme values (use None or
infinities), empty tree (true).""",
    ),
    # --- Heap / Priority Queue ---
    CodingProblem(
        id="kth-highest-score",
        title="The K-th Highest Score",
        difficulty="Medium",
        topic_id="heap",
        statement="""Given a list of exam scores and a number k, return the k-th highest score (counting repeated scores separately, so in [9, 9, 7] the 2nd highest is 9).

Example 1:
  scores = [62, 91, 78, 91, 55, 84], k = 3  ->  84

Example 2:
  scores = [40, 75, 75, 60], k = 2  ->  75

Example 3:
  scores = [8], k = 1  ->  8

Constraints:
- 1 <= k <= len(scores) <= 10^5""",
        notes="""Expected: a min-heap of size k: push each score and pop when the heap grows past k; the
top is the answer. O(n log k) time, O(k) space. Sorting is O(n log n) and a fine first
answer; quickselect is O(n) on average. Watch for: k-th highest vs k-th lowest, treating
duplicates as one value (they count separately here), off-by-one with 1-based k.""",
    ),
    CodingProblem(
        id="merge-k-feeds",
        title="Merge K Sorted Feeds",
        difficulty="Hard",
        topic_id="heap",
        statement="""You have k news feeds, each a list of timestamps sorted in increasing order. Merge them into one sorted list. Aim to do better than merging the feeds one by one.

Example 1:
  feeds = [[1, 4, 9], [2, 3, 10], [5, 8]]  ->  [1, 2, 3, 4, 5, 8, 9, 10]

Example 2:
  feeds = [[], [6], []]  ->  [6]

Example 3:
  feeds = []  ->  []

Constraints:
- 0 <= k <= 10^4; the feeds hold up to 10^4 timestamps in total.""",
        notes="""Expected: a min-heap holding (value, feed index, position) for the front of each
feed; pop the smallest, append it, push the next item from the same feed. O(N log k) time
for N items in total, O(k) heap. Divide-and-conquer pairwise merging is also O(N log k).
Merging feeds one at a time is O(N * k). Watch for: empty feeds, ties in the heap (Python
compares the next tuple field, so include an index), an empty list of feeds.""",
    ),
    # --- Backtracking ---
    CodingProblem(
        id="target-sum-combos",
        title="Coins That Add Up",
        difficulty="Medium",
        topic_id="backtracking",
        statement="""Given distinct positive coin values and a target, return every combination of coins (each value may be used any number of times) whose sum equals the target. Each combination should appear once; the order of combinations and of coins inside one doesn't matter.

Example 1:
  coins = [2, 3, 5], target = 8  ->  [[2, 2, 2, 2], [2, 3, 3], [3, 5]]

Example 2:
  coins = [4], target = 6  ->  []

Constraints:
- 1 <= len(coins) <= 30
- 1 <= target <= 40""",
        notes="""Expected: backtracking that only uses coins at or after the current index (to avoid
duplicate orderings), subtracting from the remaining target and stopping when it reaches 0
(record a copy) or goes negative; sorting first allows breaking early. Exponential in the
worst case. Watch for: duplicates like [2, 3, 3] and [3, 2, 3] from restarting at index
0, appending the mutable path without copying, no solution (empty list).""",
    ),
    CodingProblem(
        id="all-orderings",
        title="Every Seating Order",
        difficulty="Medium",
        topic_id="backtracking",
        statement="""Given a list of distinct guests (integers), return every order in which they could be seated in a row, in any order.

Example 1:
  guests = [1, 2, 3]  ->  [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]]

Example 2:
  guests = [5, 9]  ->  [[5, 9], [9, 5]]

Constraints:
- 1 <= len(guests) <= 7
- All values are different.""",
        notes="""Expected: backtracking that builds a path, choosing each unused guest in turn (a used
set or swapping in place), recording a copy when the path is full. n! orderings, O(n * n!)
time. Watch for: reusing a guest, not undoing the choice after recursing, appending the
mutable path instead of a copy.""",
    ),
    # --- Graphs ---
    CodingProblem(
        id="count-islands",
        title="How Many Islands?",
        difficulty="Medium",
        topic_id="graphs",
        statement="""A map is a grid of "1" (land) and "0" (water). An island is a group of land cells connected up, down, left or right. Return the number of islands.

Example 1:
  grid = [["1", "1", "0", "0"],
          ["0", "1", "0", "1"],
          ["0", "0", "0", "1"],
          ["1", "0", "1", "1"]]  ->  3

Example 2:
  grid = [["0", "0"],
          ["0", "0"]]  ->  0

Constraints:
- 1 <= rows, columns <= 300""",
        notes="""Expected: scan every cell; on unvisited land, count an island and flood-fill it (DFS,
BFS or union-find), marking cells visited. O(rows * cols) time and space. Watch for:
diagonal neighbours (they don't connect), bounds checks, recursion depth on large islands
(BFS or an explicit stack avoids it), mutating the input without saying so.""",
    ),
    CodingProblem(
        id="course-order",
        title="Can You Finish Every Course?",
        difficulty="Medium",
        topic_id="graphs",
        statement="""There are n courses numbered 0 to n - 1. Each pair [a, b] in prerequisites means course b must be taken before course a. Return true if it's possible to take all n courses, and false if the prerequisites make that impossible.

Example 1:
  n = 3, prerequisites = [[1, 0], [2, 1]]  ->  true   (0, then 1, then 2)

Example 2:
  n = 3, prerequisites = [[1, 0], [0, 2], [2, 1]]  ->  false   (0, 1 and 2 each wait for another)

Example 3:
  n = 2, prerequisites = []  ->  true

Constraints:
- 1 <= n <= 2000
- 0 <= len(prerequisites) <= 5000""",
        notes="""Expected: detect a cycle in the directed graph: Kahn's topological sort (count courses
removed with in-degree 0; all n means possible) or DFS with three colours (unvisited, in
progress, done). O(n + edges) time and space. Watch for: reversing the edge direction (it
doesn't change the answer but confuses the explanation), courses with no prerequisites,
self-loops, disconnected parts of the graph.""",
    ),
    # --- Intervals & Greedy ---
    CodingProblem(
        id="insert-meeting",
        title="Fit In One More Meeting",
        difficulty="Medium",
        topic_id="intervals-greedy",
        statement="""A calendar holds meetings as [start, end] pairs that don't overlap and are sorted by start time. Add a new meeting, merging it with any meetings it overlaps or touches, and return the calendar still sorted and without overlaps.

Example 1:
  meetings = [[1, 2], [4, 6], [8, 10]], new = [5, 8]  ->  [[1, 2], [4, 10]]

Example 2:
  meetings = [[3, 5]], new = [0, 1]  ->  [[0, 1], [3, 5]]

Example 3:
  meetings = [], new = [2, 4]  ->  [[2, 4]]

Constraints:
- 0 <= len(meetings) <= 10^4""",
        notes="""Expected: one pass in three phases: copy meetings that end before the new one starts,
merge every meeting that overlaps it into it (min start, max end), then copy the rest.
O(n) time, O(n) output. Appending and re-running a full merge-intervals sort is O(n log n)
and a fine first answer. Watch for: touching meetings ([4, 6] and [6, 8] merge), the new
meeting before all or after all, empty calendar.""",
    ),
    CodingProblem(
        id="rooms-needed",
        title="How Many Meeting Rooms?",
        difficulty="Medium",
        topic_id="intervals-greedy",
        statement="""Given meetings as [start, end] pairs, return the smallest number of rooms needed so that no two meetings in the same room overlap. A meeting that ends at time t and one that starts at time t can share a room.

Example 1:
  meetings = [[0, 30], [5, 10], [15, 20]]  ->  2

Example 2:
  meetings = [[9, 10], [10, 11], [11, 12]]  ->  1

Example 3:
  meetings = [[1, 4], [2, 5], [3, 6], [5, 7]]  ->  3

Constraints:
- 1 <= len(meetings) <= 10^4""",
        notes="""Expected: sort by start and keep a min-heap of end times of rooms in use; free a room
when its end <= the next start, then add the meeting; the answer is the largest heap size.
Or sort starts and ends separately and sweep with two pointers. O(n log n) time, O(n)
space. Watch for: treating touching meetings as overlapping, not sorting, counting the
final heap size instead of the maximum.""",
    ),
    # --- 1-D Dynamic Programming ---
    CodingProblem(
        id="stair-steps",
        title="Ways Up the Stairs",
        difficulty="Easy",
        topic_id="dp-1d",
        statement="""You climb a staircase of n steps, taking 1 or 2 steps at a time. Return how many different sequences of moves reach the top.

Example 1:
  n = 3  ->  3   (1+1+1, 1+2, 2+1)

Example 2:
  n = 5  ->  8

Example 3:
  n = 1  ->  1

Constraints:
- 1 <= n <= 45""",
        notes="""Expected: ways(n) = ways(n - 1) + ways(n - 2) with ways(1) = 1, ways(2) = 2, computed
bottom-up with two variables: O(n) time, O(1) space. Plain recursion is exponential;
memoization fixes it. Watch for: base cases, recognising the Fibonacci pattern, recursion
depth.""",
    ),
    CodingProblem(
        id="no-adjacent-houses",
        title="Collect Without Neighbours",
        difficulty="Medium",
        topic_id="dp-1d",
        statement="""Houses along a street each have a donation amount. You may collect from any houses as long as you never collect from two neighbouring houses. Return the largest total you can collect.

Example 1:
  amounts = [3, 10, 4, 1, 8]  ->  18   (10 + 8)

Example 2:
  amounts = [5, 1, 1, 5]  ->  10   (5 + 5)

Example 3:
  amounts = [4]  ->  4

Constraints:
- 1 <= len(amounts) <= 100
- 0 <= amounts[i] <= 400""",
        notes="""Expected: best(i) = max(best(i - 1), best(i - 2) + amounts[i]), bottom-up with two
variables: O(n) time, O(1) space. Greedy choices (every other house, or the largest first)
fail on Example 2. Watch for: one or two houses, zeros, recursion without memoization.""",
    ),
    # --- 2-D Dynamic Programming ---
    CodingProblem(
        id="common-subsequence",
        title="Longest Shared Sequence",
        difficulty="Medium",
        topic_id="dp-2d",
        statement="""Given two strings, return the length of the longest sequence of characters that appears in both in the same order, not necessarily next to each other.

Example 1:
  a = "programming", b = "gaming"  ->  6   ("gaming": g, a, m, i, n, g)

Example 2:
  a = "interview", b = "review"  ->  5   ("rview")

Example 3:
  a = "abc", b = "xyz"  ->  0

Constraints:
- 1 <= len(a), len(b) <= 1000""",
        notes="""Expected: dp[i][j] = longest for a[:i] and b[:j]: dp[i-1][j-1] + 1 when the
characters match, else max(dp[i-1][j], dp[i][j-1]). O(n * m) time; O(min(n, m)) space with
two rows. Watch for: confusing subsequence with substring (contiguous), off-by-one with
the extra empty row and column, exponential recursion without memoization.""",
    ),
    CodingProblem(
        id="edit-steps",
        title="Fewest Edits Between Two Words",
        difficulty="Hard",
        topic_id="dp-2d",
        statement="""Return the fewest single-character edits (insert a character, delete a character, or replace one character with another) that turn word a into word b.

Example 1:
  a = "kitten", b = "sitting"  ->  3   (k -> s, e -> i, add g)

Example 2:
  a = "flaw", b = "law"  ->  1

Example 3:
  a = "", b = "abc"  ->  3

Constraints:
- 0 <= len(a), len(b) <= 500""",
        notes="""Expected: dp[i][j] = edits for a[:i] -> b[:j]: dp[i-1][j-1] if the characters match,
else 1 + min(replace dp[i-1][j-1], delete dp[i-1][j], insert dp[i][j-1]); dp[i][0] = i and
dp[0][j] = j. O(n * m) time, O(min(n, m)) space with two rows. Watch for: the base row and
column, mixing up which index insert and delete move, empty strings.""",
    ),
]

BY_ID = {p.id: p for p in PROBLEMS}
