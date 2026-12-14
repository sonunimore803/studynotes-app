import crypto from "node:crypto";
import { env } from "../config/env.js";

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function randInt(min, max) {
  return crypto.randomInt(min, max + 1);
}

function pickUniqueDistractors(correctStr, candidates) {
  const set = new Set([String(correctStr)]);
  const distractors = [];
  for (const c of candidates) {
    const val = String(c);
    if (!set.has(val)) {
      set.add(val);
      distractors.push(val);
    }
    if (distractors.length === 3) break;
  }
  let bump = 1;
  while (distractors.length < 3) {
    const fallback = `${correctStr} (${bump})`;
    if (!set.has(fallback)) {
      set.add(fallback);
      distractors.push(fallback);
    }
    bump += 1;
  }
  const letters = ["A", "B", "C", "D"];
  const combined = shuffleArray([
    { text: String(correctStr), isCorrect: true },
    ...distractors.map((d) => ({ text: d, isCorrect: false })),
  ]);
  const correctIdx = combined.findIndex((o) => o.isCorrect);
  return {
    option_a: combined[0].text,
    option_b: combined[1].text,
    option_c: combined[2].text,
    option_d: combined[3].text,
    correct_option: letters[correctIdx],
  };
}

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&pi;/g, "Ï€")
    .replace(/&deg;/g, "Â°");
}

// ============================================================================
// 1. Optional LLM Integration (Gemini / OpenAI)
// ============================================================================
async function tryGenerateWithLLM({ className, subject, chapterTopic, medium = "English", count }) {
  const languageInstructions = medium === "Hindi"
    ? "Write every question, answer option, and explanation entirely in Hindi using Devanagari script. Do not use any Latin letters or English words. Translate the subject and topic as needed; use Devanagari numerals."
    : "Write every question, answer option, and explanation in English.";
  const prompt = `Generate exactly ${count} NCERT/CBSE board-standard Multiple Choice Questions (MCQs) in JSON array format for Class ${className}, Subject: ${subject}, Chapter/Topic: "${chapterTopic}".
${languageInstructions}
Each item in the JSON array MUST strictly have:
- "question_text": string
- "option_a": string
- "option_b": string
- "option_c": string
- "option_d": string
- "correct_option": "A" | "B" | "C" | "D"
- "explanation": concise 1-2 sentence explanation
Return ONLY valid JSON array, no markdown fences.`;

  if (env.quizAi.geminiApiKey) {
    const geminiModels = ["gemini-3.5-flash-lite", "gemini-flash-latest"];
    for (const model of geminiModels) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          env.quizAi.geminiApiKey
        )}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.7,
            },
          }),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          console.warn(`[StudyNotes Quiz] ${model} failed (${res.status}): ${errText.slice(0, 180)}`);
          continue;
        }
        const data = await res.json();
        const rawText = (data?.candidates?.[0]?.content?.parts || [])
          .map((p) => p?.text || "")
          .join("")
          .replace(/^```json\s*/i, "")
          .replace(/```$/i, "")
          .trim();
        const parsed = JSON.parse(rawText);
        const valid = normalizeAiQuestions(parsed, medium);
        if (valid.length >= Math.min(count, 5)) {
          return { source: `gemini_ai:${model}`, questions: valid };
        }
      } catch (err) {
        console.warn(`[StudyNotes Quiz] ${model} error: ${err?.message || err}`);
      }
    }
  }

  if (env.quizAi.openaiApiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.quizAi.openaiApiKey}`,
        },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.7,
          messages: [
            { role: "system", content: "You output strict JSON arrays of school exam MCQs." },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const rawText = (data?.choices?.[0]?.message?.content || "")
          .replace(/^```json\s*/i, "")
          .replace(/```$/i, "")
          .trim();
        const parsed = JSON.parse(rawText);
        const valid = normalizeAiQuestions(parsed, medium);
        if (valid.length >= Math.min(count, 5)) {
          return { source: "openai_ai", questions: valid };
        }
      }
    } catch {
      // fall through cleanly
    }
  }

  return null;
}

function normalizeAiQuestions(items, medium = "English") {
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const q of items) {
    if (
      q &&
      q.question_text &&
      q.option_a &&
      q.option_b &&
      q.option_c &&
      q.option_d &&
      ["A", "B", "C", "D"].includes(String(q.correct_option).toUpperCase())
    ) {
      const question = {
        question_text: String(q.question_text).trim(),
        option_a: String(q.option_a).trim(),
        option_b: String(q.option_b).trim(),
        option_c: String(q.option_c).trim(),
        option_d: String(q.option_d).trim(),
        correct_option: String(q.correct_option).toUpperCase(),
        explanation: String(
          q.explanation || (medium === "Hindi" ? "यह पाठ्यक्रम का सत्यापित सिद्धांत है।" : "Verified syllabus concept.")
        ).trim(),
      };
      if (
        medium !== "Hindi" ||
        Object.entries(question)
          .filter(([key]) => key !== "correct_option")
          .map(([, value]) => value)
          .every((value) => /[\u0900-\u097F]/.test(value) && !/[A-Za-z]/.test(value))
      ) {
        out.push(question);
      }
    }
  }
  return out;
}

// ============================================================================
// 2. External OpenTDB Quiz API Adapter (Optional Supplement for Core Subjects)
// ============================================================================
function mapSubjectToOpenTdbCategory(subject) {
  const s = String(subject || "").toLowerCase();
  if (s.includes("math")) return 19;
  if (s.includes("computer") || s.includes("it")) return 18;
  if (s.includes("science") || s.includes("physics") || s.includes("chem") || s.includes("bio")) return 17;
  if (s.includes("history")) return 23;
  if (s.includes("geo")) return 22;
  return null;
}

async function tryFetchExternalQuizApi({ subject, count }) {
  if (!env.quizAi.enableExternalQuizApi) return [];
  const cat = mapSubjectToOpenTdbCategory(subject);
  if (!cat) return [];

  try {
    const fetchCount = Math.min(8, count);
    const res = await fetch(
      `https://opentdb.com/api.php?amount=${fetchCount}&category=${cat}&type=multiple`,
      { signal: AbortSignal.timeout(2200) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    if (data?.response_code !== 0 || !Array.isArray(data.results)) return [];

    return data.results.map((item) => {
      const correct = decodeHtmlEntities(item.correct_answer);
      const wrongs = (item.incorrect_answers || []).map(decodeHtmlEntities);
      const opts = pickUniqueDistractors(correct, wrongs);
      return {
        question_text: decodeHtmlEntities(item.question),
        ...opts,
        explanation: `Correct answer: ${correct} (${decodeHtmlEntities(item.category)}).`,
      };
    });
  } catch {
    return [];
  }
}

// ============================================================================
// 3. Built-in Smart Parametric + NCERT/Board Syllabus MCQ Generator
// ============================================================================
function generateParametricQuestions({ className, subject, chapterTopic, medium = "English", needed }) {
  const clsNum = parseInt(String(className), 10) || 10;
  const sub = String(subject || "").toLowerCase();
  const topic = String(chapterTopic || "").toLowerCase();
  const generated = [];

  for (let i = 0; i < needed * 3 && generated.length < needed; i++) {
    if (sub.includes("math")) {
      if (clsNum <= 8) {
        const variant = i % 4;
        if (variant === 0) {
          const a = randInt(12, 48);
          const b = randInt(6, 24);
          const sum = a * b;
          const opts = pickUniqueDistractors(sum, [sum + b, sum - a, a + b]);
          generated.push({
            question_text: `Calculate the value of ${a} Ã— ${b}:`,
            ...opts,
            explanation: `Multiplying ${a} by ${b} gives ${sum}.`,
          });
        } else if (variant === 1) {
          const base = randInt(4, 15) * 10;
          const pct = [10, 20, 25, 50][randInt(0, 3)];
          const ans = (base * pct) / 100;
          const opts = pickUniqueDistractors(ans, [ans + 5, ans * 2, Math.max(1, ans - 4)]);
          generated.push({
            question_text: `What is ${pct}% of ${base}?`,
            ...opts,
            explanation: `${pct}% of ${base} = (${pct}/100) Ã— ${base} = ${ans}.`,
          });
        } else if (variant === 2) {
          const l = randInt(7, 22);
          const w = randInt(4, 14);
          const perim = 2 * (l + w);
          const opts = pickUniqueDistractors(`${perim} cm`, [`${l * w} cm`, `${l + w} cm`, `${perim + 4} cm`]);
          generated.push({
            question_text: `A rectangle has length ${l} cm and breadth ${w} cm. What is its perimeter?`,
            ...opts,
            explanation: `Perimeter of rectangle = 2 Ã— (length + breadth) = 2 Ã— (${l} + ${w}) = ${perim} cm.`,
          });
        } else {
          const x = randInt(3, 14);
          const c = randInt(4, 18);
          const rhs = 2 * x + c;
          const opts = pickUniqueDistractors(x, [x + 2, Math.max(1, x - 2), rhs]);
          generated.push({
            question_text: `Solve for x: 2x + ${c} = ${rhs}`,
            ...opts,
            explanation: `2x = ${rhs} âˆ’ ${c} = ${2 * x}, therefore x = ${x}.`,
          });
        }
      } else if (clsNum <= 10) {
        const variant = topic.includes("ap") || topic.includes("progression")
          ? 2
          : topic.includes("trig")
          ? 3
          : i % 5;

        if (variant === 0) {
          // Quadratic Discriminant / Equal roots
          const r = randInt(2, 9);
          const b = 2 * r;
          const k = r * r;
          const opts = pickUniqueDistractors(k, [k + r, b, r * 2 + 1]);
          generated.push({
            question_text: `For what value of k does the quadratic equation xÂ² + ${b}x + k = 0 have two equal real roots?`,
            ...opts,
            explanation: `For equal roots, Discriminant D = bÂ² âˆ’ 4ac = 0 => (${b})Â² âˆ’ 4(1)(k) = 0 => k = ${b * b}/4 = ${k}.`,
          });
        } else if (variant === 1) {
          // HCF & LCM identity
          const g = randInt(3, 11);
          const p = randInt(2, 5);
          const q = p === 2 ? 3 : p === 3 ? 5 : 7;
          const a = g * p;
          const b = g * q;
          const lcm = g * p * q;
          const opts = pickUniqueDistractors(lcm, [g, a * b, lcm + g]);
          generated.push({
            question_text: `If HCF(${a}, ${b}) = ${g}, what is LCM(${a}, ${b})?`,
            ...opts,
            explanation: `Using HCF(a,b) Ã— LCM(a,b) = a Ã— b: LCM = (${a} Ã— ${b}) / ${g} = ${lcm}.`,
          });
        } else if (variant === 2) {
          // Arithmetic Progression nth term
          const a = randInt(2, 12);
          const d = randInt(2, 7);
          const n = randInt(6, 12);
          const an = a + (n - 1) * d;
          const opts = pickUniqueDistractors(an, [an + d, an - d, a + n * d]);
          generated.push({
            question_text: `Find the ${n}th term of the AP: ${a}, ${a + d}, ${a + 2 * d}, ...`,
            ...opts,
            explanation: `Using aâ‚™ = a + (n âˆ’ 1)d: a_${n} = ${a} + (${n} âˆ’ 1)Ã—${d} = ${an}.`,
          });
        } else if (variant === 3) {
          const deg = [30, 45, 60][randInt(0, 2)];
          const mapping = {
            30: { q: "sin 30Â° + cos 60Â°", ans: "1", wrongs: ["1/2", "âˆš3", "0"] },
            45: { q: "sinÂ² 45Â° + cosÂ² 45Â°", ans: "1", wrongs: ["1/2", "2", "âˆš2"] },
            60: { q: "tanÂ² 60Â° âˆ’ secÂ² 60Â°", ans: "âˆ’1", wrongs: ["1", "0", "3"] },
          }[deg];
          const opts = pickUniqueDistractors(mapping.ans, mapping.wrongs);
          generated.push({
            question_text: `Evaluate: ${mapping.q}`,
            ...opts,
            explanation: `Substituting standard trigonometric values yields ${mapping.ans}.`,
          });
        } else {
          // Coordinate geometry distance from origin
          const triples = [
            [3, 4, 5],
            [6, 8, 10],
            [5, 12, 13],
            [8, 15, 17],
          ];
          const [x, y, dist] = triples[randInt(0, triples.length - 1)];
          const opts = pickUniqueDistractors(dist, [x + y, dist + 2, Math.abs(y - x)]);
          generated.push({
            question_text: `What is the distance of point P(${x}, ${y}) from the origin (0, 0)?`,
            ...opts,
            explanation: `Distance = âˆš(xÂ² + yÂ²) = âˆš(${x}Â² + ${y}Â²) = âˆš${x * x + y * y} = ${dist} units.`,
          });
        }
      } else {
        // Class 11th-12th Maths (Determinants, Derivatives, Vectors)
        const variant = i % 3;
        if (variant === 0) {
          const a = randInt(2, 7);
          const b = randInt(1, 5);
          const c = randInt(1, 4);
          const d = randInt(2, 6);
          const det = a * d - b * c;
          const opts = pickUniqueDistractors(det, [a * d + b * c, a + d, det + 3]);
          generated.push({
            question_text: `Evaluate the 2Ã—2 determinant | [${a}, ${b}] ; [${c}, ${d}] |:`,
            ...opts,
            explanation: `det = (${a} Ã— ${d}) âˆ’ (${b} Ã— ${c}) = ${a * d} âˆ’ ${b * c} = ${det}.`,
          });
        } else if (variant === 1) {
          const k = randInt(2, 6);
          const p = randInt(2, 5);
          const x = randInt(1, 3);
          const val = k * p * Math.pow(x, p - 1);
          const opts = pickUniqueDistractors(val, [k * Math.pow(x, p), val + k, p * Math.pow(x, p)]);
          generated.push({
            question_text: `If f(x) = ${k}x^${p}, find f'(${x}):`,
            ...opts,
            explanation: `f'(x) = ${k * p}x^${p - 1}. At x = ${x}, f'(${x}) = ${val}.`,
          });
        } else {
          const r = randInt(2, 6);
          const opts = pickUniqueDistractors(r * r, [2 * r, r, r * r + 1]);
          generated.push({
            question_text: `If vector a = ${r}iÌ‚ + 0jÌ‚ + 0kÌ‚, what is |a|Â²?`,
            ...opts,
            explanation: `|a| = ${r}, so |a|Â² = ${r * r}.`,
          });
        }
      }
    } else if (sub.includes("phys") || (sub.includes("science") && i % 2 === 0)) {
      const variant = i % 3;
      if (variant === 0) {
        const I = randInt(2, 6);
        const R = randInt(3, 12);
        const V = I * R;
        const opts = pickUniqueDistractors(`${V} V`, [`${R + I} V`, `${Math.round(R / I)} V`, `${V + 4} V`]);
        generated.push({
          question_text: `A current of ${I} A flows through a resistor of ${R} Î©. Calculate the potential difference across it.`,
          ...opts,
          explanation: `By Ohm's Law, V = I Ã— R = ${I} Ã— ${R} = ${V} V.`,
        });
      } else if (variant === 1) {
        const m = randInt(2, 10);
        const a = randInt(2, 8);
        const F = m * a;
        const opts = pickUniqueDistractors(`${F} N`, [`${m + a} N`, `${F + 5} N`, `${Math.max(1, m - a)} N`]);
        generated.push({
          question_text: `What net force is required to accelerate a ${m} kg body at ${a} m/sÂ²?`,
          ...opts,
          explanation: `Using Newton's Second Law, F = m Ã— a = ${m} Ã— ${a} = ${F} N.`,
        });
      } else {
        const f = randInt(10, 30);
        const P = Number((100 / f).toFixed(2));
        const opts = pickUniqueDistractors(`+${P} D`, [`âˆ’${P} D`, `+${f} D`, `+${(P * 2).toFixed(2)} D`]);
        generated.push({
          question_text: `Find the power of a convex lens having focal length +${f} cm:`,
          ...opts,
          explanation: `P = 100 / f(cm) = 100 / ${f} = +${P} Dioptre (D).`,
        });
      }
    }
  }

  return generated;
}

const SYLLABUS_MCQ_BANK = [
  // Maths 5-8
  { minCls: 5, maxCls: 8, sub: "math", tags: ["number", "place", "fraction", "rational"], q: "Which number is the multiplicative identity for all rational numbers?", a: "1", w: ["0", "âˆ’1", "10"], exp: "Multiplying any number by 1 keeps its value unchanged." },
  { minCls: 5, maxCls: 8, sub: "math", tags: ["rational", "inverse"], q: "What is the additive inverse of âˆ’7/9?", a: "7/9", w: ["âˆ’9/7", "9/7", "0"], exp: "âˆ’7/9 + 7/9 = 0, so 7/9 is the additive inverse." },
  { minCls: 5, maxCls: 8, sub: "math", tags: ["geometry", "triangle", "angle"], q: "The sum of all interior angles of a quadrilateral is always:", a: "360Â°", w: ["180Â°", "270Â°", "540Â°"], exp: "A quadrilateral can be split into two triangles: 2 Ã— 180Â° = 360Â°." },
  { minCls: 5, maxCls: 8, sub: "math", tags: ["fraction", "ratio", "number"], q: "How many lakhs make 1 million in the International system?", a: "10 lakhs", w: ["100 lakhs", "1 lakh", "1000 lakhs"], exp: "1 million = 1,000,000 = 10 Ã— 1,00,000 = 10 lakhs." },
  { minCls: 5, maxCls: 8, sub: "math", tags: ["algebra", "equation"], q: "An equation with highest power of variable equal to 1 is called:", a: "Linear equation", w: ["Quadratic equation", "Cubic equation", "Constant"], exp: "Degree 1 equations are linear equations." },
  { minCls: 5, maxCls: 8, sub: "math", tags: ["mensuration", "area"], q: "Area of a triangle with base b and height h is:", a: "(1/2) Ã— b Ã— h", w: ["b Ã— h", "2 Ã— (b + h)", "bÂ² Ã— h"], exp: "Standard triangle area formula is Â½ Ã— base Ã— height." },

  // Science 5-8
  { minCls: 5, maxCls: 8, sub: "science", tags: ["food", "nutrition", "plant"], q: "Which reagent turns blue-black in the presence of starch?", a: "Dilute iodine solution", w: ["Benedict's solution", "Lime water", "Phenolphthalein"], exp: "Iodine reacts with starch to produce a deep blue-black colour." },
  { minCls: 5, maxCls: 8, sub: "science", tags: ["plant", "nutrition", "photosynthesis"], q: "Which gas is released as a by-product during photosynthesis?", a: "Oxygen (Oâ‚‚)", w: ["Carbon dioxide", "Nitrogen", "Methane"], exp: "Plants absorb COâ‚‚ and release Oâ‚‚ during photosynthesis." },
  { minCls: 5, maxCls: 8, sub: "science", tags: ["food", "vitamin", "deficiency"], q: "Deficiency of Vitamin C causes which disease?", a: "Scurvy", w: ["Rickets", "Goitre", "Beriberi"], exp: "Lack of Vitamin C leads to bleeding gums (Scurvy)." },
  { minCls: 5, maxCls: 8, sub: "science", tags: ["microorganism", "nitrogen"], q: "Which bacterium fixes atmospheric nitrogen in root nodules of legumes?", a: "Rhizobium", w: ["Lactobacillus", "Amoeba", "Penicillium"], exp: "Rhizobium lives symbiotically in leguminous roots." },
  { minCls: 5, maxCls: 8, sub: "science", tags: ["force", "pressure"], q: "The SI unit of pressure is:", a: "Pascal (N/mÂ²)", w: ["Newton", "Joule", "Watt"], exp: "Pressure = Force / Area, measured in Pascals (N/mÂ²)." },
  { minCls: 5, maxCls: 8, sub: "science", tags: ["light", "sound"], q: "Sound cannot travel through:", a: "Vacuum", w: ["Steel", "Water", "Air"], exp: "Sound is a mechanical wave requiring a material medium." },

  // Maths 9-10
  { minCls: 9, maxCls: 10, sub: "math", tags: ["real", "number", "euclid"], q: "A number ending with digit 0 must always have which prime factors?", a: "2 and 5", w: ["2 and 3", "3 and 5", "5 and 7"], exp: "10 = 2 Ã— 5, so both 2 and 5 must appear in its prime factorisation." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["real", "irrational"], q: "The product of a non-zero rational number and an irrational number is:", a: "Always irrational", w: ["Always rational", "Zero", "Always an integer"], exp: "Multiplying a non-zero rational with an irrational always yields an irrational number." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["quadratic", "polynomial"], q: "If the discriminant D = bÂ² âˆ’ 4ac of a quadratic equation is negative (D < 0), the roots are:", a: "No real roots", w: ["Two equal real roots", "Two distinct real roots", "Always integers"], exp: "Negative D makes âˆšD imaginary, yielding no real roots." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["polynomial", "quadratic"], q: "If Î± and Î² are zeroes of axÂ² + bx + c = 0, then Î± + Î² equals:", a: "âˆ’b/a", w: ["c/a", "b/a", "âˆ’c/a"], exp: "By Vieta's relation, sum of zeroes Î± + Î² = âˆ’b/a and Î±Î² = c/a." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["trig", "triangle"], q: "Which trigonometric identity holds true for all Î¸?", a: "sinÂ²Î¸ + cosÂ²Î¸ = 1", w: ["sinÂ²Î¸ âˆ’ cosÂ²Î¸ = 1", "tanÂ²Î¸ + secÂ²Î¸ = 1", "sin Î¸ + cos Î¸ = 1"], exp: "Pythagorean identity: sinÂ²Î¸ + cosÂ²Î¸ = 1." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["circle", "tangent"], q: "How many tangents can be drawn from an external point to a circle?", a: "2", w: ["1", "Infinitely many", "0"], exp: "Exactly two tangents of equal length can be drawn from an external point." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["probability"], q: "The sum of probabilities of all elementary events of an experiment is:", a: "1", w: ["0", "0.5", "Depends on sample size"], exp: "Total probability across all mutually exclusive outcomes equals 1." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["linear", "equation"], q: "A pair of linear equations aâ‚x + bâ‚y + câ‚ = 0 and aâ‚‚x + bâ‚‚y + câ‚‚ = 0 has infinitely many solutions when:", a: "aâ‚/aâ‚‚ = bâ‚/bâ‚‚ = câ‚/câ‚‚", w: ["aâ‚/aâ‚‚ â‰  bâ‚/bâ‚‚", "aâ‚/aâ‚‚ = bâ‚/bâ‚‚ â‰  câ‚/câ‚‚", "aâ‚aâ‚‚ + bâ‚bâ‚‚ = 0"], exp: "Coincident lines share all points when all three ratios are equal." },

  // Science 9-10
  { minCls: 9, maxCls: 10, sub: "science", tags: ["chemical", "reaction", "redox"], q: "Heating green ferrous sulphate crystals yields which reddish-brown solid?", a: "Feâ‚‚Oâ‚ƒ", w: ["FeO", "FeS", "Fe(OH)â‚ƒ"], exp: "2FeSOâ‚„ â†’ Feâ‚‚Oâ‚ƒ (reddish-brown) + SOâ‚‚ + SOâ‚ƒ." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["chemical", "rancidity"], q: "Which gas is flushed inside chips packets to prevent oxidation?", a: "Nitrogen", w: ["Oxygen", "Hydrogen", "Chlorine"], exp: "Nitrogen is unreactive and prevents rancidity." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["chemical", "acid", "base"], q: "What is the pH value of pure neutral water at 25Â°C?", a: "7", w: ["0", "5.5", "14"], exp: "Neutral solutions have pH = 7; <7 is acidic and >7 is basic." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["matter", "evaporation"], q: "100Â°C on the Kelvin temperature scale equals:", a: "373 K", w: ["173 K", "273 K", "100 K"], exp: "K = Â°C + 273 => 100 + 273 = 373 K." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["light", "mirror", "lens"], q: "Which mirror is always used as a rear-view mirror in vehicles?", a: "Convex mirror", w: ["Concave mirror", "Plane mirror", "Parabolic mirror"], exp: "Convex mirrors give an erect, diminished image with a wider field of view." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["electricity", "ohm"], q: "The commercial unit of electrical energy (1 kWh) equals:", a: "3.6 Ã— 10â¶ J", w: ["3.6 Ã— 10Â³ J", "1000 J", "3600 J"], exp: "1 kWh = 1000 W Ã— 3600 s = 3.6 Ã— 10â¶ Joules." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["life", "biology", "respiration"], q: "The breakdown of pyruvate to give COâ‚‚, water and energy takes place in:", a: "Mitochondria", w: ["Cytoplasm", "Chloroplast", "Nucleus"], exp: "Aerobic respiration occurs inside mitochondria." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["chemical", "precipitate"], q: "The white precipitate formed when BaClâ‚‚ reacts with Naâ‚‚SOâ‚„ is:", a: "BaSOâ‚„", w: ["NaCl", "Ba(OH)â‚‚", "Naâ‚‚S"], exp: "Double displacement forms insoluble white Barium Sulphate (BaSOâ‚„)." },

  // Social Science 8-10
  { minCls: 8, maxCls: 10, sub: "social", tags: ["nationalism", "europe", "history"], q: "Who hosted the Congress of Vienna in 1815?", a: "Duke Metternich", w: ["Giuseppe Mazzini", "Otto von Bismarck", "Napoleon Bonaparte"], exp: "Austrian Chancellor Duke Metternich hosted the Treaty of Vienna (1815)." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["nationalism", "europe", "napoleon"], q: "In which year was the Napoleonic Civil Code introduced?", a: "1804", w: ["1789", "1815", "1848"], exp: "The Civil Code of 1804 abolished birth-based privileges." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["nationalism", "germany"], q: "Who was the chief architect of German Unification (1871)?", a: "Otto von Bismarck", w: ["Garibaldi", "Count Cavour", "Kaiser William II"], exp: "Prussian Chief Minister Bismarck led German unification." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["india", "gandhi", "history"], q: "In which year did the Non-Cooperation Movement begin in India?", a: "1921", w: ["1915", "1930", "1942"], exp: "The Non-Cooperationâ€“Khilafat Movement began in January 1921." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["economics", "money", "credit"], q: "In India, who issues currency notes on behalf of the Central Government?", a: "Reserve Bank of India (RBI)", w: ["State Bank of India", "NITI Aayog", "SEBI"], exp: "RBI has the sole legal authority to issue currency notes in India." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["geography", "soil", "resource"], q: "Black soil (Regur soil) is most suitable for growing which crop?", a: "Cotton", w: ["Tea", "Rice", "Jute"], exp: "Deccan trap black soil retains moisture and is ideal for cotton." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["civics", "power", "democracy"], q: "A system where power is divided between central and state governments is called:", a: "Federalism", w: ["Unitary rule", "Dictatorship", "Monarchy"], exp: "Federalism shares constitutional authority across tiers of government." },

  // Physics 11-12
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["electrostatics", "charge", "gauss"], q: "The SI unit of electric flux is:", a: "NÂ·mÂ²/C", w: ["N/C", "C/mÂ²", "J/C"], exp: "Flux Î¦ = EÂ·A has units (N/C)Â·mÂ² = NÂ·mÂ²/C." },
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["electrostatics", "gauss", "shell"], q: "Inside a uniformly charged thin spherical shell, the electric field is:", a: "Zero", w: ["kq/rÂ²", "kq/RÂ²", "Infinite"], exp: "By Gauss's law, a Gaussian sphere inside encloses zero charge (q_enc = 0)." },
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["dipole", "electrostatics"], q: "Torque on an electric dipole p in a uniform electric field E is:", a: "p Ã— E (pE sinÎ¸)", w: ["p Â· E (pE cosÎ¸)", "Zero always", "qE"], exp: "Torque Ï„ = pE sinÎ¸ tends to align the dipole with E." },
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["units", "dimension"], q: "What is the dimensional formula of Force?", a: "[MÂ¹ LÂ¹ Tâ»Â²]", w: ["[MÂ¹ LÂ² Tâ»Â²]", "[MÂ¹ LÂ¹ Tâ»Â¹]", "[Mâ° LÂ¹ Tâ»Â²]"], exp: "Force = mass Ã— acceleration => [M][L Tâ»Â²] = [MÂ¹LÂ¹Tâ»Â²]." },
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["optics", "wave"], q: "Splitting of white light into seven constituent colours is called:", a: "Dispersion", w: ["Diffraction", "Polarisation", "Interference"], exp: "Dispersion occurs because refractive index varies with wavelength." },
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["current", "kirchhoff"], q: "Kirchhoff's Junction Rule (First Law) is based on conservation of:", a: "Electric Charge", w: ["Energy", "Momentum", "Mass"], exp: "Total current entering a junction equals total current leaving it (charge conservation)." },

  // Chemistry 11-12
  { minCls: 11, maxCls: 12, sub: "chem", tags: ["solution", "colligative", "raoult"], q: "Which colligative property is preferred to determine molar mass of polymers/proteins?", a: "Osmotic pressure", w: ["Elevation in boiling point", "Depression in freezing point", "Lowering of vapour pressure"], exp: "Osmotic pressure gives measurable magnitude even at room temperature for dilute macromolecular solutions." },
  { minCls: 11, maxCls: 12, sub: "chem", tags: ["solution", "raoult", "henry"], q: "According to Henry's Law, solubility of a gas in a liquid increases when:", a: "Partial pressure increases", w: ["Temperature increases sharply", "Pressure decreases", "Molar mass drops to zero"], exp: "p = K_H Â· x: higher gas pressure raises mole fraction dissolved." },
  { minCls: 11, maxCls: 12, sub: "chem", tags: ["mole", "avogadro"], q: "How many particles are present in 1 mole of any substance?", a: "6.022 Ã— 10Â²Â³", w: ["6.022 Ã— 10Â²Â²", "3.011 Ã— 10Â²Â³", "1.602 Ã— 10â»Â¹â¹"], exp: "Avogadro's constant N_A = 6.022 Ã— 10Â²Â³ molâ»Â¹." },
  { minCls: 11, maxCls: 12, sub: "chem", tags: ["kinetics", "rate"], q: "For a first-order reaction, half-life tâ‚/â‚‚ is:", a: "Independent of initial concentration", w: ["Directly proportional to [R]â‚€", "Inversely proportional to [R]â‚€", "Always zero"], exp: "For 1st order: tâ‚/â‚‚ = 0.693 / k, independent of [R]â‚€." },
  { minCls: 11, maxCls: 12, sub: "chem", tags: ["electrochemistry", "cell"], q: "In a galvanic cell, oxidation always occurs at the:", a: "Anode", w: ["Cathode", "Salt bridge", "External wire"], exp: "Anode is the site of oxidation (loss of electrons) in both galvanic and electrolytic cells." },

  // English 5-12
  { minCls: 5, maxCls: 12, sub: "english", tags: ["grammar", "tense", "letter"], q: "Choose the correct passive voice of: 'The teacher praised the student.'", a: "The student was praised by the teacher.", w: ["The student is praised by the teacher.", "The student had praised the teacher.", "The student will be praised."], exp: "Simple past active ('praised') converts to 'was/were + past participle'." },
  { minCls: 5, maxCls: 12, sub: "english", tags: ["grammar", "modal"], q: "Fill in the blank: 'You _____ wear a helmet while riding a two-wheeler.' (Obligation)", a: "must", w: ["might", "could", "would"], exp: "'Must' expresses strong obligation or safety rule." },
  { minCls: 9, maxCls: 10, sub: "english", tags: ["letter", "god", "lencho"], q: "In 'A Letter to God', why did Lencho become angry after counting the money?", a: "He received only 70 pesos instead of 100 pesos.", w: ["The envelope was empty.", "The postmaster insulted him.", "The bank refused to cash the note."], exp: "Lencho asked for 100 pesos and doubted the post office staff when he found 70 pesos." },

  // Biology / Commerce / CS
  { minCls: 11, maxCls: 12, sub: "bio", tags: ["cell", "genetics", "dna"], q: "Which enzyme synthesizes a new DNA strand during DNA replication?", a: "DNA Polymerase", w: ["RNA Ligase", "Amylase", "Pepsin"], exp: "DNA-dependent DNA polymerase catalyzes polymerization of deoxynucleotides." },
  { minCls: 11, maxCls: 12, sub: "account", tags: ["balance", "journal", "ledger"], q: "The basic accounting equation is:", a: "Assets = Liabilities + Capital", w: ["Assets + Capital = Liabilities", "Capital = Assets + Liabilities", "Revenue = Expenses"], exp: "Every business resource (Asset) equals claims by outsiders (Liabilities) plus owner (Capital)." },
  { minCls: 5, maxCls: 12, sub: "computer", tags: ["python", "sql", "it"], q: "Which SQL command retrieves rows from a database table?", a: "SELECT", w: ["INSERT", "UPDATE", "CREATE"], exp: "SELECT queries data from database tables." },
];

function getSyllabusMatches({ className, subject, chapterTopic, medium = "English" }) {
  const clsNum = parseInt(String(className), 10) || 10;
  const sub = String(subject || "").toLowerCase();
  const topic = String(chapterTopic || "").toLowerCase();

  const scored = [];
  for (const item of SYLLABUS_MCQ_BANK) {
    let score = 0;
    const subMatch =
      sub.includes(item.sub) ||
      (item.sub === "science" && (sub.includes("phys") || sub.includes("chem") || sub.includes("bio"))) ||
      (item.sub === "social" && (sub.includes("hist") || sub.includes("geo") || sub.includes("econ") || sub.includes("civics")));

    if (subMatch) score += 10;
    if (clsNum >= item.minCls && clsNum <= item.maxCls) score += 5;
    if (item.tags.some((t) => topic.includes(t))) score += 8;

    if (score >= 10) {
      scored.push({ score, item });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map(({ item }) => {
    const opts = pickUniqueDistractors(item.a, item.w);
    return {
      question_text: item.q,
      ...opts,
      explanation: item.exp,
    };
  });
}

function toHindiDigits(value) {
  return String(value).replace(/\d/g, (digit) => "०१२३४५६७८९"[Number(digit)]);
}

function generateHindiQuestions({ subject, count }) {
  const subjectText = String(subject || "").toLowerCase();
  const isMath = subjectText.includes("math") || subjectText.includes("गणित");
  const isScience =
    subjectText.includes("science") ||
    subjectText.includes("physics") ||
    subjectText.includes("chem") ||
    subjectText.includes("bio");
  const concepts = isScience
    ? [
        ["प्रकाश संश्लेषण के समय पौधे कौन-सी गैस छोड़ते हैं?", "ऑक्सीजन", ["नाइट्रोजन", "हाइड्रोजन", "कार्बन डाइऑक्साइड"], "प्रकाश संश्लेषण के समय पौधे ऑक्सीजन छोड़ते हैं।"],
        ["जल का क्वथनांक कितना होता है?", "१०० अंश सेल्सियस", ["० अंश सेल्सियस", "५० अंश सेल्सियस", "२०० अंश सेल्सियस"], "सामान्य वायुदाब पर जल १०० अंश सेल्सियस पर उबलता है।"],
        ["बल की अंतरराष्ट्रीय इकाई क्या है?", "न्यूटन", ["जूल", "वाट", "पास्कल"], "बल की अंतरराष्ट्रीय इकाई न्यूटन है।"],
        ["मानव शरीर में रक्त पंप करने वाला अंग कौन-सा है?", "हृदय", ["फेफड़ा", "यकृत", "गुर्दा"], "हृदय रक्त को पूरे शरीर में पंप करता है।"],
        ["ध्वनि किस माध्यम में यात्रा नहीं कर सकती?", "निर्वात", ["जल", "वायु", "इस्पात"], "ध्वनि को यात्रा करने के लिए पदार्थ का माध्यम चाहिए।"],
        ["पत्तियाँ अपना भोजन किस प्रक्रिया से बनाती हैं?", "प्रकाश संश्लेषण", ["वाष्पीकरण", "पाचन", "संघनन"], "पौधे प्रकाश संश्लेषण द्वारा भोजन बनाते हैं।"],
        ["मानव शरीर की सबसे छोटी संरचनात्मक इकाई क्या है?", "कोशिका", ["ऊतक", "अंग", "अस्थि"], "कोशिका शरीर की सबसे छोटी संरचनात्मक और क्रियात्मक इकाई है।"],
        ["विद्युत धारा की अंतरराष्ट्रीय इकाई क्या है?", "ऐम्पियर", ["वोल्ट", "ओम", "कूलॉम"], "विद्युत धारा को ऐम्पियर में मापा जाता है।"],
        ["पृथ्वी को प्रकाश और ऊष्मा का मुख्य स्रोत क्या देता है?", "सूर्य", ["चंद्रमा", "मंगल", "शुक्र"], "सूर्य पृथ्वी को अधिकांश प्रकाश और ऊष्मा देता है।"],
        ["हरे पौधों में प्रकाश को ग्रहण करने वाला वर्णक कौन-सा है?", "क्लोरोफिल", ["हीमोग्लोबिन", "मेलेनिन", "केराटिन"], "क्लोरोफिल सूर्य के प्रकाश को ग्रहण करता है।"],
      ]
    : subjectText.includes("social") ||
      subjectText.includes("history") ||
      subjectText.includes("geography") ||
      subjectText.includes("civics") ||
      subjectText.includes("econom")
    ? [
        ["भारत की राजधानी कौन-सी है?", "नई दिल्ली", ["मुंबई", "कोलकाता", "चेन्नई"], "नई दिल्ली भारत की राजधानी है।"],
        ["भारत का संविधान कब लागू हुआ?", "२६ जनवरी १९५०", ["१५ अगस्त १९४७", "२६ नवंबर १९४९", "२ अक्टूबर १९५०"], "भारत का संविधान २६ जनवरी १९५० को लागू हुआ।"],
        ["भारत का राष्ट्रीय पशु कौन-सा है?", "बाघ", ["हाथी", "सिंह", "मोर"], "बाघ भारत का राष्ट्रीय पशु है।"],
        ["भारत की सबसे लंबी नदी कौन-सी है?", "गंगा", ["गोदावरी", "नर्मदा", "कावेरी"], "गंगा भारत की सबसे लंबी नदी है।"],
        ["भारत में स्वतंत्रता दिवस कब मनाया जाता है?", "१५ अगस्त", ["२६ जनवरी", "२ अक्टूबर", "१४ नवंबर"], "भारत को १५ अगस्त १९४७ को स्वतंत्रता मिली।"],
        ["भारत का राष्ट्रीय ध्वज किस नाम से जाना जाता है?", "तिरंगा", ["पंचरंगा", "धवल ध्वज", "कमल ध्वज"], "भारत के राष्ट्रीय ध्वज में तीन रंग हैं, इसलिए इसे तिरंगा कहते हैं।"],
        ["भारत में गणतंत्र दिवस कब मनाया जाता है?", "२६ जनवरी", ["१५ अगस्त", "५ सितंबर", "१४ नवंबर"], "गणतंत्र दिवस संविधान लागू होने की स्मृति में मनाया जाता है।"],
        ["भारत का राष्ट्रीय फूल कौन-सा है?", "कमल", ["गुलाब", "चमेली", "सूरजमुखी"], "कमल भारत का राष्ट्रीय फूल है।"],
        ["भारत का राष्ट्रीय पक्षी कौन-सा है?", "मोर", ["तोता", "हंस", "गरुड़"], "मोर भारत का राष्ट्रीय पक्षी है।"],
        ["भारत का राष्ट्रीय गान किसने लिखा?", "रवींद्रनाथ टैगोर", ["महात्मा गांधी", "सुभाषचंद्र बोस", "सरोजिनी नायडू"], "रवींद्रनाथ टैगोर ने जन गण मन की रचना की।"],
      ]
    : [
        ["सप्ताह में कितने दिन होते हैं?", "सात", ["पाँच", "छह", "आठ"], "एक सप्ताह में सात दिन होते हैं।"],
        ["वर्ष में कितने महीने होते हैं?", "बारह", ["दस", "ग्यारह", "तेरह"], "एक वर्ष में बारह महीने होते हैं।"],
        ["सूर्य किस दिशा से उगता है?", "पूर्व", ["पश्चिम", "उत्तर", "दक्षिण"], "पृथ्वी के घूर्णन के कारण सूर्य पूर्व में उगता दिखाई देता है।"],
        ["इंद्रधनुष में कितने रंग होते हैं?", "सात", ["पाँच", "छह", "आठ"], "इंद्रधनुष में सात रंग दिखाई देते हैं।"],
        ["पृथ्वी का प्राकृतिक उपग्रह कौन-सा है?", "चंद्रमा", ["सूर्य", "मंगल", "शुक्र"], "चंद्रमा पृथ्वी का प्राकृतिक उपग्रह है।"],
        ["एक दर्जन में कितनी वस्तुएँ होती हैं?", "बारह", ["दस", "ग्यारह", "चौदह"], "एक दर्जन में बारह वस्तुएँ होती हैं।"],
        ["भारत का राष्ट्रीय पशु कौन-सा है?", "बाघ", ["हाथी", "सिंह", "मोर"], "बाघ भारत का राष्ट्रीय पशु है।"],
        ["पौधे मिट्टी से जल किस भाग द्वारा लेते हैं?", "जड़", ["फूल", "फल", "पत्ती"], "जड़ें मिट्टी से जल और खनिज लेती हैं।"],
        ["दिन और रात किस कारण होते हैं?", "पृथ्वी के घूर्णन से", ["चंद्रमा के घूमने से", "बादलों के चलने से", "समुद्र की लहरों से"], "पृथ्वी अपने अक्ष पर घूमती है, जिससे दिन और रात होते हैं।"],
        ["पानी जमने पर क्या बनता है?", "बर्फ", ["भाप", "वायु", "मिट्टी"], "पानी जमने पर बर्फ बनता है।"],
      ];

  const questions = [];
  for (let index = 0; index < count; index += 1) {
    if (isMath) {
      const a = randInt(12, 49);
      const b = randInt(5, 35);
      const sum = a + b;
      const options = pickUniqueDistractors(
        toHindiDigits(sum),
        [toHindiDigits(sum + 2), toHindiDigits(Math.max(0, sum - 3)), toHindiDigits(sum + 10)]
      );
      questions.push({
        question_text: `प्रश्न ${toHindiDigits(index + 1)}: ${toHindiDigits(a)} और ${toHindiDigits(b)} का योग कितना है?`,
        ...options,
        explanation: `${toHindiDigits(a)} और ${toHindiDigits(b)} को जोड़ने पर ${toHindiDigits(sum)} मिलता है।`,
      });
      continue;
    }

    const [question, answer, wrongAnswers, explanation] = concepts[index % concepts.length];
    questions.push({
      question_text: `प्रश्न ${toHindiDigits(index + 1)}: ${question}`,
      ...pickUniqueDistractors(answer, wrongAnswers),
      explanation,
    });
  }
  return questions;
}

/**
 * Generates `count` (10..20) syllabus-aligned MCQs for Class 5th-12th.
 * Priority: AI LLM (if key set) -> Syllabus Bank + Parametric Generator + Optional External Quiz API.
 */
export async function generateDynamicQuiz({
  className,
  subject,
  chapterTopic,
  medium = "English",
  count = 10,
}) {
  const targetCount = Math.max(5, Math.min(20, Number(count) || 10));

  // 1. Try LLM (Gemini / OpenAI) if configured
  const aiRes = await tryGenerateWithLLM({
    className,
    subject,
    chapterTopic,
    medium,
    count: targetCount,
  });
  if (aiRes && aiRes.questions.length >= targetCount) {
    return {
      generator_source: aiRes.source,
      questions: aiRes.questions.slice(0, targetCount).map((q, idx) => ({
        id: idx + 1,
        question_order: idx + 1,
        ...q,
      })),
    };
  }

  if (medium === "Hindi") {
    return {
      generator_source: "hindi_syllabus_engine",
      questions: generateHindiQuestions({ subject, count: targetCount }).map((q, idx) => ({
        id: idx + 1,
        question_order: idx + 1,
        ...q,
      })),
    };
  }

  // 2. Smart Syllabus Bank + Parametric Problem Engine (+ optional OpenTDB supplement)
  const seenText = new Set();
  const pool = [];

  const pushUnique = (q) => {
    const key = String(q.question_text).trim().toLowerCase();
    if (!seenText.has(key)) {
      seenText.add(key);
      pool.push(q);
    }
  };

  if (aiRes?.questions?.length) {
    aiRes.questions.forEach(pushUnique);
  }

  // Prioritize topic-matched NCERT/Board MCQs
  const syllabusMatches = getSyllabusMatches({ className, subject, chapterTopic, medium });
  syllabusMatches.forEach(pushUnique);

  // Add fresh dynamically computed numerical/conceptual questions
  const parametric = generateParametricQuestions({
    className,
    subject,
    chapterTopic,
    needed: targetCount,
  });
  parametric.forEach(pushUnique);

  // Supplement with External Quiz API (OpenTDB) if still needing more variety
  if (pool.length < targetCount) {
    const ext = await tryFetchExternalQuizApi({
      subject,
      count: targetCount - pool.length,
    });
    ext.forEach(pushUnique);
  }

  // Ultimate guarantee: fill remaining slots from broader grade-band syllabus bank + parametric
  if (pool.length < targetCount) {
    const broader = shuffleArray(SYLLABUS_MCQ_BANK).map((item) => ({
      question_text: item.q,
      ...pickUniqueDistractors(item.a, item.w),
      explanation: item.exp,
    }));
    broader.forEach(pushUnique);
  }

  while (pool.length < targetCount) {
    const a = randInt(10, 99);
    const b = randInt(5, 49);
    const ans = a + b;
    const opts = pickUniqueDistractors(ans, [ans + 2, ans - 3, ans + 10]);
    pushUnique({
      question_text: `[${subject} â€¢ ${chapterTopic}] Quick Concept Check: What is ${a} + ${b}?`,
      ...opts,
      explanation: `${a} + ${b} = ${ans}.`,
    });
  }

  const finalQuestions = shuffleArray(pool.slice(0, targetCount)).map((q, idx) => ({
    id: idx + 1,
    question_order: idx + 1,
    ...q,
  }));

  return {
    generator_source: "syllabus_api_engine",
    questions: finalQuestions,
  };
}

