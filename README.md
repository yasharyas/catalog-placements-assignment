# Polynomial Secret Reconstruction

Recover the constant term (the "secret") of a polynomial from encoded point shares stored in `input.json`. The script `solve.js` reads the file, decodes each share (converting mixed‐radix string encodings to base 10), and applies Lagrange interpolation at x = 0 to obtain the constant term.

---
## 1. Problem Overview
You are given:
* A JSON input containing:
  * `keys.n` – total number of provided point shares.
  * `keys.k` – minimum number of shares required (k = degree + 1).
  * Numeric keys (`"1"`, `"2"`, ...) each mapping to an object `{ base, value }` representing y in a given base at integer x.
* Goal: Recover the constant coefficient `c` of an (k−1)-degree polynomial f(x) that passes through at least k of the provided points.

This mirrors the core mechanism of threshold (Shamir-like) secret sharing: the secret is f(0). Any k valid shares suffice; fewer reveal nothing about `c`.

---
## 2. Input File Format (`input.json`)
```jsonc
{
  "keys": { "n": <total_points>, "k": <threshold> },
  "1": { "base": "10", "value": "123" },
  "2": { "base": "2",  "value": "111101" },
  // ... more numeric keys ...
}
```
Rules:
* Bases supported: 2–36 (uses digits 0–9 and A–Z case-insensitive).
* Each numeric key name is interpreted as x (integer ≥ 1).
* `value` is validated to contain only digits legal for its `base`.
* All x values used for interpolation must be distinct.

---
## 3. Running the Solver
### Prerequisites
* Node.js (≥ 10 recommended for stability). If Windows shell lacks `node`, WSL can be used.

### Windows PowerShell (if `node` available)
```powershell
node solve.js
```

### Via WSL (if native Windows Node not installed)
```powershell
wsl bash -lc "cd '/mnt/d/CODING/hashira placom drive' && node solve.js"
```

Output: A single line (no newline enforced) containing only the recovered constant term.

---
## 4. Algorithmic Steps
1. Read `input.json`.
2. Parse JSON; fail fast with contextual messages if unreadable/malformed.
3. Extract `k` (threshold) and gather all numeric keys.
4. For each point:
   * Validate base (2–36), value string, and digits.
   * Convert value to base-10 integer (y).
5. Sort points by x and take the first k (deterministic subset selection). (Could be adapted to choose any k distinct points.)
6. Compute f(0) using Lagrange interpolation:
   * Exact path: BigInt rational arithmetic accumulates Σ y_i * Π (0 − x_j)/(x_i − x_j).
   * Simplify numerators/denominators incrementally with GCD to avoid overflow.
   * Ensure result is an integer (secret sharing context expects integral constant).
7. Fallback (only if BigInt path fails) to floating computation with rounding tolerance.
8. Print constant.

---
## 5. Lagrange Interpolation (at x = 0)
Given k points (x_i, y_i) defining a polynomial of degree ≤ k−1:
```
f(0) = Σ_{i=1..k} y_i * L_i(0)
L_i(0) = Π_{j≠i} (0 - x_j) / (x_i - x_j)
```
BigInt arithmetic avoids floating precision problems that emerge with large products/ratios.

---
## 6. Error Handling & Messages
The script produces human-friendly diagnostics:
| Situation | Example Message |
|-----------|-----------------|
| Missing file | `Failed to read input file 'input.json'. Please ensure the file exists and is readable.` |
| Invalid JSON | `Failed to parse 'input.json' as JSON...` |
| Missing k | `Missing required property 'keys.k'...` |
| Invalid base | `Invalid base '40' for x=5. Expected integer 2..36.` |
| Bad digit | `Digit 'G' invalid for base 16 at x=2.` |
| Not enough points | `Not enough points to interpolate. Found 4, but k=6 requires at least 6 distinct points.` |
| Duplicate x | `Duplicate x value detected: 3` |
| Non-integer result | `Resulting constant not an integer (unexpected).` |

All errors exit with non-zero status; success prints only the secret.

---
## 7. Edge Cases Considered
* k < 2 (rejected).
* Bases outside [2, 36].
* Empty / missing value strings.
* Illegal digits for a base (case-insensitive check).
* Insufficient distinct x values.
* Large magnitudes (handled via BigInt; rational reduction using GCD).
* Floating fallback only if necessary (should rarely trigger).

---
## 8. Modifying Behavior
| Goal | Adjustment |
|------|-----------|
| Use a different subset of k points | Change `points.slice(0, k)` to pick any chosen distinct subset (e.g., random or specific indices). |
| Force floating method only | Replace call to `lagrangeConstantBigInt` with `lagrangeConstant`. |
| Accept newline in output | Add `console.log(constant);` instead of `process.stdout.write`. |
| Return all coefficients | Implement a system of linear equations (e.g., Gaussian elimination with BigInt) instead of only evaluating f(0). |

---
## 9. Conceptual Background (Research Notes)
### Secret Sharing (Shamir-style)
Shamir's Secret Sharing picks a random polynomial f(x) of degree t−1 over a finite field with f(0) = secret. Any t points reconstruct f(0) via interpolation; fewer give no information. This implementation mirrors that algebra but operates with arbitrary big integers instead of a finite field (so it lacks modular reduction and cryptographic guarantees).

### Why Lagrange?
Lagrange interpolation offers a direct formula that is simple to implement for point evaluation at a single x (here x=0). For performance with large k or repeated queries, one might use barycentric interpolation variants or precomputation to reduce complexity.

### Numerical Stability vs. Exact Arithmetic
Floating-point interpolation can accumulate rounding error, especially with large x spread or high k. Using BigInt rational arithmetic yields exact integer results, eliminating drift and the need for ad-hoc rounding heuristics.

### Complexity
Time: O(k^2) for interpolation (pairwise products). Space: O(k) for the selected subset. Suitable for typical secret sharing thresholds (k usually small—under a few hundred).

---
## 10. Verifying Correctness
1. Create a known polynomial (e.g., f(x)=3x^2+5x+7) and generate k points.
2. Encode each y into random bases; build `input.json`.
3. Run script; expect output 7.
4. Introduce an invalid digit to confirm graceful error handling.

Optional quick Node REPL snippet to generate points:
```js
// Example generator
const f = x => 3*x*x + 5*x + 7;
for (let x=1;x<=5;x++) console.log(x, f(x));
```

---
## 11. Future Enhancements
* Modular arithmetic support (finite field prime) for genuine cryptographic semantics.
* Automatic selection of an error-free subset (skip corrupted shares).
* Coefficient reconstruction and validation.
* CLI options (input file path, random subset selection, output formatting).

---
## 12. Minimal API Summary
| Function | Purpose |
|----------|---------|
| `decodeValue(baseStr, valueStr, xLabel)` | Validate/convert encoded y to Number. |
| `collectPoints(dataObj)` | Extract & sort point objects `{x,y}`. |
| `lagrangeConstant(points, k)` | Floating-point fallback interpolation. |
| `lagrangeConstantBigInt(points, k)` | Exact BigInt rational interpolation. |

---
## 13. Quick Start TL;DR
```powershell
# (Adjust path if not in project directory)
node solve.js
```
Output = secret constant term (f(0)).

---
## 14. License / Usage
Provided for educational/demo purposes illustrating polynomial interpolation and secret reconstruction mechanics. Not production-ready cryptography.

---
Feel free to adapt and extend. Contributions or questions welcome.
