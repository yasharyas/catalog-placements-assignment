// Reads input.json, decodes points, validates data, and performs Lagrange interpolation
// to recover the constant term (secret) c of a polynomial of degree k-1.
// Output: ONLY the constant term (no extra whitespace or text).
// Robust against malformed JSON, invalid bases/digits, duplicate x values, and insufficient points.

const fs = require('fs');

// Validate and convert a value string in a given base (2..36) to a base-10 number.
function decodeValue(baseStr, valueStr, xLabel) {
	const base = Number(baseStr);
	if (!Number.isInteger(base) || base < 2 || base > 36) {
		throw new Error(`Invalid base '${baseStr}' for x=${xLabel}. Expected integer 2..36.`);
	}
	if (typeof valueStr !== 'string' || valueStr.length === 0) {
		throw new Error(`Missing/empty value for x=${xLabel}.`);
	}
	const upper = valueStr.toUpperCase();
	const validChars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(0, base);
	for (const ch of upper) {
		if (!validChars.includes(ch)) {
			throw new Error(`Digit '${ch}' invalid for base ${base} at x=${xLabel}.`);
		}
	}
	// parseInt handles both digits and letters up to base 36.
	return parseInt(upper, base);
}

// Compute f(0) via Lagrange interpolation using the first k points (degree k-1 polynomial).
function lagrangeConstant(points, k) {
	if (k < 1) throw new Error('k must be >= 1');
	if (points.length < k) throw new Error('Insufficient points for interpolation');
	const usedPoints = points.slice(0, k);

	// Check for duplicate x values in the selected subset (would make interpolation undefined).
	const seen = new Set();
	for (const p of usedPoints) {
		if (seen.has(p.x)) throw new Error(`Duplicate x value detected: ${p.x}`);
		seen.add(p.x);
	}

	const xTarget = 0; // We need constant term => f(0).
	let constant = 0;
	for (let i = 0; i < usedPoints.length; i++) {
		const { x: xi, y: yi } = usedPoints[i];
		let liAtZero = 1; // L_i(0)
		for (let j = 0; j < usedPoints.length; j++) {
			if (i === j) continue;
			const xj = usedPoints[j].x;
			liAtZero *= (xTarget - xj) / (xi - xj);
		}
		constant += yi * liAtZero;
	}
	// Mitigate floating error for near-integer results.
	const rounded = Math.round(constant);
	return Math.abs(constant - rounded) < 1e-9 ? rounded : constant;
}

// Exact integer constant using BigInt rational arithmetic. Assumes the true constant is integer.
function lagrangeConstantBigInt(points, k) {
	if (k < 1) throw new Error('k must be >= 1');
	if (points.length < k) throw new Error('Insufficient points for interpolation');
	const usedPoints = points.slice(0, k).map(p => ({ x: BigInt(p.x), y: BigInt(p.y) }));
	const seenX = new Set();
	for (const p of usedPoints) {
		if (seenX.has(p.x.toString())) throw new Error(`Duplicate x value detected: ${p.x}`);
		seenX.add(p.x.toString());
	}
	const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) { const t = a % b; a = b; b = t; } return a; };
	const xTarget = 0n;
	let sumNum = 0n; // accumulated numerator
	let sumDen = 1n; // accumulated denominator
	for (let i = 0; i < usedPoints.length; i++) {
		const { x: xi, y: yi } = usedPoints[i];
		let num = 1n; // numerator of L_i(0)
		let den = 1n; // denominator of L_i(0)
		for (let j = 0; j < usedPoints.length; j++) {
			if (i === j) continue;
			const xj = usedPoints[j].x;
			num *= (xTarget - xj); // -xj
			den *= (xi - xj);
			// Reduce occasionally to control growth
			const g1 = gcd(num, den);
			if (g1 > 1n) { num /= g1; den /= g1; }
		}
		// term = yi * num / den
		let termNum = yi * num;
		let termDen = den;
		const g2 = gcd(termNum, termDen);
		if (g2 > 1n) { termNum /= g2; termDen /= g2; }
		// Add to global sum: sumNum/sumDen + termNum/termDen
		sumNum = sumNum * termDen + termNum * sumDen;
		sumDen = sumDen * termDen;
		const g3 = gcd(sumNum, sumDen);
		if (g3 > 1n) { sumNum /= g3; sumDen /= g3; }
	}
	if (sumDen === 0n) throw new Error('Zero denominator encountered');
	if (sumNum % sumDen !== 0n) {
		throw new Error('Resulting constant not an integer (unexpected).');
	}
	return sumNum / sumDen; // BigInt
}

function collectPoints(dataObj) {
	return Object.keys(dataObj)
		.filter(key => /^\d+$/.test(key)) // Only numeric keys are point x-coordinates
		.map(key => {
			const pointObj = dataObj[key];
			if (!pointObj || typeof pointObj !== 'object') {
				throw new Error(`Malformed point for x=${key}`);
			}
			const y = decodeValue(pointObj.base, pointObj.value, key);
			return { x: Number(key), y };
		})
		.sort((a, b) => a.x - b.x);
}

function main() {
	const inputFile = 'input.json';
	let rawJson;
		try {
			rawJson = fs.readFileSync(inputFile, 'utf8');
		} catch (err) {
			console.error(`Failed to read input file '${inputFile}'. Please ensure the file exists and is readable.`);
			process.exit(1);
		}

	let data;
		try {
			data = JSON.parse(rawJson);
		} catch (err) {
			console.error(`Failed to parse '${inputFile}' as JSON. Please check for syntax errors (unexpected commas, missing braces, etc.).`);
			process.exit(1);
		}

		if (!data.keys || typeof data.keys.k === 'undefined') {
			console.error("Missing required property 'keys.k' indicating how many points (k) are needed to reconstruct the polynomial.");
			process.exit(1);
		}

	const k = Number(data.keys.k);
		if (!Number.isInteger(k) || k < 2) {
			console.error(`Invalid value for k: '${data.keys.k}'. It must be an integer >= 2 (k = degree + 1).`);
			process.exit(1);
		}

	let points;
		try {
			points = collectPoints(data);
		} catch (err) {
			console.error(`Failed to decode points: ${err.message}`);
			process.exit(1);
		}

		if (points.length < k) {
			console.error(`Not enough points to interpolate. Found ${points.length}, but k=${k} requires at least ${k} distinct points.`);
			process.exit(1);
		}

		let constant;
		try {
			// Prefer exact BigInt path first.
			constant = lagrangeConstantBigInt(points, k).toString();
		} catch (bigErr) {
			try {
				// Fallback to floating Lagrange (may lose precision for large numbers).
				const approx = lagrangeConstant(points, k);
				constant = String(approx);
			} catch (floatErr) {
				console.error(`Interpolation failed: ${bigErr.message}`);
				process.exit(1);
			}
		}

		// Output ONLY the constant term value.
		process.stdout.write(constant);
}

main();
