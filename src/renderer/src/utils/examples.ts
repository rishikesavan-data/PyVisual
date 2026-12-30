/** Built-in example programs (in memory only; never written to disk). */
export const DEFAULT_PROGRAM = `# Welcome to PyVisual! Press Debug (F6) to visualize, or Run (F5).
def factorial(n):
    if n == 1:
        return 1
    return n * factorial(n - 1)


scores = [72, 95, 88]
scores.append(100)
best = scores        # best and scores refer to the SAME list object

total = 0
for s in scores:
    total += s

student = {"name": "Ada", "average": total / len(scores)}
print("Average:", student["average"])
print("4! =", factorial(4))
`

export interface Example {
  title: string
  code: string
}

export const EXAMPLES: Example[] = [
  { title: 'Variables', code: 'a = 10\nb = 20\nc = a + b\nprint(c)\n' },
  { title: 'For loop', code: 'for i in range(5):\n    print(i)\n' },
  { title: 'Nested loops', code: 'for i in range(3):\n    for j in range(2):\n        print(i, j)\n' },
  { title: 'Lists', code: 'numbers = [10, 20, 30]\nnumbers.append(40)\nnumbers[0] = 100\nnumbers.pop()\n' },
  {
    title: 'Dictionaries',
    code: 'student = {\n    "name": "Rishi",\n    "age": 22\n}\n\nstudent["age"] = 23\nstudent["course"] = "Python"\n'
  },
  {
    title: 'Functions',
    code: 'def add(a, b):\n    result = a + b\n    return result\n\nanswer = add(10, 20)\nprint(answer)\n'
  },
  {
    title: 'Recursion',
    code: 'def factorial(n):\n    if n == 1:\n        return 1\n\n    return n * factorial(n - 1)\n\nprint(factorial(4))\n'
  },
  { title: 'While loop', code: 'count = 0\n\nwhile count < 4:\n    count += 1\n\nprint(count)\n' },
  { title: 'Exceptions', code: 'a = 10\nb = 0\n\nresult = a / b\nprint(result)\n' },
  { title: 'Mutable references', code: 'a = [1, 2, 3]\nb = a\n\nb.append(4)\n\nprint(a)\nprint(b)\n' },
  {
    title: 'Classes & objects',
    code:
      'class Node:\n    def __init__(self, value):\n        self.value = value\n        self.next = None\n\n' +
      'head = Node(1)\nhead.next = Node(2)\nhead.next.next = Node(3)\n\nnode = head\nwhile node:\n    print(node.value)\n    node = node.next\n'
  },
  {
    title: 'Input',
    code: 'name = input("What is your name? ")\ntimes = int(input("How many greetings? "))\nfor _ in range(times):\n    print("Hello,", name)\n'
  }
]
