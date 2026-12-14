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
    .replace(/&pi;/g, "pi")
    .replace(/&deg;/g, " deg");
}

// ============================================================================
// 1. Optional LLM Integration (Gemini / OpenAI)
// ============================================================================
async function tryGenerateWithLLM({ className, subject, chapterTopic, medium = "English", count }) {
  const languageInstructions = medium === "Hindi"
    ? `Write every question, option, and explanation in simple, natural, everyday modern school Hindi used in NCERT/CBSE/MP Board Class ${className} textbooks. Avoid archaic or heavy Sanskritized "dev bhasha" words.
STRICT RULES FOR HINDI:
- Use only English/Arabic numerals 0-9 (write 19, 26, 45, 10th). NEVER use Devanagari digits (१ २ ३ ४ ५ ६ ७ ८ ९ ०).
- Keep math and science symbols in English: x, y, cm, kg, H2O, CO2, sin, cos, tan, NaCl.
- Questions MUST match the Class ${className} board exam syllabus for "${chapterTopic}" (for Class 10th use chapters such as Quadratic Equations, Trigonometry, Chemical Reactions and Equations, Life Processes, Electricity). Never ask trivial primary-school arithmetic such as 19 + 26.`
    : "Write every question, answer option, and explanation in English.";
  const prompt = `Generate exactly ${count} NCERT/CBSE/MP Board exam-standard Multiple Choice Questions (MCQs) in JSON array format for Class ${className}, Subject: ${subject}, Chapter/Topic: "${chapterTopic}".
Difficulty must strictly match Class ${className} board exams, not a lower class.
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

function toArabicNumerals(value) {
  const digits = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };
  return String(value || "").replace(/[०-९]/g, (digit) => digits[digit] || digit);
}

const HINDI_TECHNICAL_TOKENS = new Set([
  "a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o", "p", "q", "r", "s", "t", "u", "v", "w", "x", "y", "z",
  "sin", "cos", "tan", "cot", "sec", "cosec", "sqrt", "theta", "pi", "deg", "cm", "mm", "km", "kg", "mg", "ml", "ms", "ohm", "pa", "na", "cl", "fe", "so", "co", "ca", "oh", "h2o", "co2", "o2", "n2", "h2", "naoh", "nacl", "fe2o3", "fe2so4", "so2", "so3",
]);
const ENGLISH_PROSE_WORDS =
  /\b(?:the|is|are|was|were|what|which|when|where|why|how|because|therefore|answer|correct|class|question|following|choose|select|find|calculate|evaluate|write|given|value|using|from|with|does|have|has|your|you|called|means|according|equation)\b/i;

function isHindiTechnicalExpression(value) {
  if (!/^[A-Za-z0-9\s()[\]{}_^.+*/=×÷%°Ω-]+$/.test(value)) return false;
  const words = value.match(/[A-Za-z]+/g) || [];
  return words.every((word) => HINDI_TECHNICAL_TOKENS.has(word.toLowerCase()));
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
        question_text: toArabicNumerals(q.question_text).trim(),
        option_a: toArabicNumerals(q.option_a).trim(),
        option_b: toArabicNumerals(q.option_b).trim(),
        option_c: toArabicNumerals(q.option_c).trim(),
        option_d: toArabicNumerals(q.option_d).trim(),
        correct_option: String(q.correct_option).toUpperCase(),
        explanation: toArabicNumerals(
          q.explanation || (medium === "Hindi" ? "यह Class syllabus का सही concept है।" : "Verified syllabus concept.")
        ).trim(),
      };
      const textFields = [
        question.question_text,
        question.option_a,
        question.option_b,
        question.option_c,
        question.option_d,
        question.explanation,
      ];
      const containsHindi = (value) => /[\u0900-\u097F]/.test(value);
      const hindiOk =
        medium !== "Hindi" ||
        containsHindi(question.question_text) &&
        !ENGLISH_PROSE_WORDS.test(question.question_text) &&
        containsHindi(question.explanation) &&
        !ENGLISH_PROSE_WORDS.test(question.explanation) &&
        [question.option_a, question.option_b, question.option_c, question.option_d].every(
          (value) =>
            !ENGLISH_PROSE_WORDS.test(value) &&
            (containsHindi(value) || isHindiTechnicalExpression(value))
        ) &&
        textFields.every((value) => !/[०-९]/.test(value));
      if (hindiOk) {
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
            question_text: `Calculate the value of ${a} x ${b}:`,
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
            explanation: `${pct}% of ${base} = (${pct}/100) x ${base} = ${ans}.`,
          });
        } else if (variant === 2) {
          const l = randInt(7, 22);
          const w = randInt(4, 14);
          const perim = 2 * (l + w);
          const opts = pickUniqueDistractors(`${perim} cm`, [`${l * w} cm`, `${l + w} cm`, `${perim + 4} cm`]);
          generated.push({
            question_text: `A rectangle has length ${l} cm and breadth ${w} cm. What is its perimeter?`,
            ...opts,
            explanation: `Perimeter of rectangle = 2 x (length + breadth) = 2 x (${l} + ${w}) = ${perim} cm.`,
          });
        } else {
          const x = randInt(3, 14);
          const c = randInt(4, 18);
          const rhs = 2 * x + c;
          const opts = pickUniqueDistractors(x, [x + 2, Math.max(1, x - 2), rhs]);
          generated.push({
            question_text: `Solve for x: 2x + ${c} = ${rhs}`,
            ...opts,
            explanation: `2x = ${rhs} - ${c} = ${2 * x}, therefore x = ${x}.`,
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
            question_text: `For what value of k does the quadratic equation x^2 + ${b}x + k = 0 have two equal real roots?`,
            ...opts,
            explanation: `For equal roots, Discriminant D = b^2 - 4ac = 0 => (${b})^2 - 4(1)(k) = 0 => k = ${b * b}/4 = ${k}.`,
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
            explanation: `Using HCF(a,b) x LCM(a,b) = a x b: LCM = (${a} x ${b}) / ${g} = ${lcm}.`,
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
            explanation: `Using an = a + (n - 1)d: a_${n} = ${a} + (${n} - 1)x${d} = ${an}.`,
          });
        } else if (variant === 3) {
          const deg = [30, 45, 60][randInt(0, 2)];
          const mapping = {
            30: { q: "sin 30 deg + cos 60 deg", ans: "1", wrongs: ["1/2", "sqrt3", "0"] },
            45: { q: "sin^2 45 deg + cos^2 45 deg", ans: "1", wrongs: ["1/2", "2", "sqrt2"] },
            60: { q: "tan^2 60 deg - sec^2 60 deg", ans: "-1", wrongs: ["1", "0", "3"] },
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
            explanation: `Distance = sqrt(x^2 + y^2) = sqrt(${x}^2 + ${y}^2) = sqrt${x * x + y * y} = ${dist} units.`,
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
            question_text: `Evaluate the 2x2 determinant | [${a}, ${b}] ; [${c}, ${d}] |:`,
            ...opts,
            explanation: `det = (${a} x ${d}) - (${b} x ${c}) = ${a * d} - ${b * c} = ${det}.`,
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
            question_text: `If vector a = ${r}i + 0j + 0k, what is |a|^2?`,
            ...opts,
            explanation: `|a| = ${r}, so |a|^2 = ${r * r}.`,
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
          question_text: `A current of ${I} A flows through a resistor of ${R} ohm. Calculate the potential difference across it.`,
          ...opts,
          explanation: `By Ohm's Law, V = I x R = ${I} x ${R} = ${V} V.`,
        });
      } else if (variant === 1) {
        const m = randInt(2, 10);
        const a = randInt(2, 8);
        const F = m * a;
        const opts = pickUniqueDistractors(`${F} N`, [`${m + a} N`, `${F + 5} N`, `${Math.max(1, m - a)} N`]);
        generated.push({
          question_text: `What net force is required to accelerate a ${m} kg body at ${a} m/s^2?`,
          ...opts,
          explanation: `Using Newton's Second Law, F = m x a = ${m} x ${a} = ${F} N.`,
        });
      } else {
        const f = randInt(10, 30);
        const P = Number((100 / f).toFixed(2));
        const opts = pickUniqueDistractors(`+${P} D`, [`-${P} D`, `+${f} D`, `+${(P * 2).toFixed(2)} D`]);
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
  { minCls: 5, maxCls: 8, sub: "math", tags: ["number", "place", "fraction", "rational"], q: "Which number is the multiplicative identity for all rational numbers?", a: "1", w: ["0", "-1", "10"], exp: "Multiplying any number by 1 keeps its value unchanged." },
  { minCls: 5, maxCls: 8, sub: "math", tags: ["rational", "inverse"], q: "What is the additive inverse of -7/9?", a: "7/9", w: ["-9/7", "9/7", "0"], exp: "-7/9 + 7/9 = 0, so 7/9 is the additive inverse." },
  { minCls: 5, maxCls: 8, sub: "math", tags: ["geometry", "triangle", "angle"], q: "The sum of all interior angles of a quadrilateral is always:", a: "360 deg", w: ["180 deg", "270 deg", "540 deg"], exp: "A quadrilateral can be split into two triangles: 2 x 180 deg = 360 deg." },
  { minCls: 5, maxCls: 8, sub: "math", tags: ["fraction", "ratio", "number"], q: "How many lakhs make 1 million in the International system?", a: "10 lakhs", w: ["100 lakhs", "1 lakh", "1000 lakhs"], exp: "1 million = 1,000,000 = 10 x 1,00,000 = 10 lakhs." },
  { minCls: 5, maxCls: 8, sub: "math", tags: ["algebra", "equation"], q: "An equation with highest power of variable equal to 1 is called:", a: "Linear equation", w: ["Quadratic equation", "Cubic equation", "Constant"], exp: "Degree 1 equations are linear equations." },
  { minCls: 5, maxCls: 8, sub: "math", tags: ["mensuration", "area"], q: "Area of a triangle with base b and height h is:", a: "(1/2) x b x h", w: ["b x h", "2 x (b + h)", "b^2 x h"], exp: "Standard triangle area formula is 1/2 x base x height." },

  // Science 5-8
  { minCls: 5, maxCls: 8, sub: "science", tags: ["food", "nutrition", "plant"], q: "Which reagent turns blue-black in the presence of starch?", a: "Dilute iodine solution", w: ["Benedict's solution", "Lime water", "Phenolphthalein"], exp: "Iodine reacts with starch to produce a deep blue-black colour." },
  { minCls: 5, maxCls: 8, sub: "science", tags: ["plant", "nutrition", "photosynthesis"], q: "Which gas is released as a by-product during photosynthesis?", a: "Oxygen (O2)", w: ["Carbon dioxide", "Nitrogen", "Methane"], exp: "Plants absorb CO2 and release O2 during photosynthesis." },
  { minCls: 5, maxCls: 8, sub: "science", tags: ["food", "vitamin", "deficiency"], q: "Deficiency of Vitamin C causes which disease?", a: "Scurvy", w: ["Rickets", "Goitre", "Beriberi"], exp: "Lack of Vitamin C leads to bleeding gums (Scurvy)." },
  { minCls: 5, maxCls: 8, sub: "science", tags: ["microorganism", "nitrogen"], q: "Which bacterium fixes atmospheric nitrogen in root nodules of legumes?", a: "Rhizobium", w: ["Lactobacillus", "Amoeba", "Penicillium"], exp: "Rhizobium lives symbiotically in leguminous roots." },
  { minCls: 5, maxCls: 8, sub: "science", tags: ["force", "pressure"], q: "The SI unit of pressure is:", a: "Pascal (N/m^2)", w: ["Newton", "Joule", "Watt"], exp: "Pressure = Force / Area, measured in Pascals (N/m^2)." },
  { minCls: 5, maxCls: 8, sub: "science", tags: ["light", "sound"], q: "Sound cannot travel through:", a: "Vacuum", w: ["Steel", "Water", "Air"], exp: "Sound is a mechanical wave requiring a material medium." },

  // Maths 9-10
  { minCls: 9, maxCls: 10, sub: "math", tags: ["real", "number", "euclid"], q: "A number ending with digit 0 must always have which prime factors?", a: "2 and 5", w: ["2 and 3", "3 and 5", "5 and 7"], exp: "10 = 2 x 5, so both 2 and 5 must appear in its prime factorisation." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["real", "irrational"], q: "The product of a non-zero rational number and an irrational number is:", a: "Always irrational", w: ["Always rational", "Zero", "Always an integer"], exp: "Multiplying a non-zero rational with an irrational always yields an irrational number." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["quadratic", "polynomial"], q: "If the discriminant D = b^2 - 4ac of a quadratic equation is negative (D < 0), the roots are:", a: "No real roots", w: ["Two equal real roots", "Two distinct real roots", "Always integers"], exp: "Negative D makes sqrtD imaginary, yielding no real roots." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["polynomial", "quadratic"], q: "If alpha and beta are zeroes of ax^2 + bx + c = 0, then alpha + beta equals:", a: "-b/a", w: ["c/a", "b/a", "-c/a"], exp: "By Vieta's relation, sum of zeroes alpha + beta = -b/a and alphabeta = c/a." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["trig", "triangle"], q: "Which trigonometric identity holds true for all theta?", a: "sin^2theta + cos^2theta = 1", w: ["sin^2theta - cos^2theta = 1", "tan^2theta + sec^2theta = 1", "sin theta + cos theta = 1"], exp: "Pythagorean identity: sin^2theta + cos^2theta = 1." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["circle", "tangent"], q: "How many tangents can be drawn from an external point to a circle?", a: "2", w: ["1", "Infinitely many", "0"], exp: "Exactly two tangents of equal length can be drawn from an external point." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["probability"], q: "The sum of probabilities of all elementary events of an experiment is:", a: "1", w: ["0", "0.5", "Depends on sample size"], exp: "Total probability across all mutually exclusive outcomes equals 1." },
  { minCls: 9, maxCls: 10, sub: "math", tags: ["linear", "equation"], q: "A pair of linear equations a1x + b1y + c1 = 0 and a2x + b2y + c2 = 0 has infinitely many solutions when:", a: "a1/a2 = b1/b2 = c1/c2", w: ["a1/a2 !=  b1/b2", "a1/a2 = b1/b2 !=  c1/c2", "a1a2 + b1b2 = 0"], exp: "Coincident lines share all points when all three ratios are equal." },

  // Science 9-10
  { minCls: 9, maxCls: 10, sub: "science", tags: ["chemical", "reaction", "redox"], q: "Heating green ferrous sulphate crystals yields which reddish-brown solid?", a: "Fe2O3", w: ["FeO", "FeS", "Fe(OH)3"], exp: "2FeSO4 -> Fe2O3 (reddish-brown) + SO2 + SO3." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["chemical", "rancidity"], q: "Which gas is flushed inside chips packets to prevent oxidation?", a: "Nitrogen", w: ["Oxygen", "Hydrogen", "Chlorine"], exp: "Nitrogen is unreactive and prevents rancidity." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["chemical", "acid", "base"], q: "What is the pH value of pure neutral water at 25 degC?", a: "7", w: ["0", "5.5", "14"], exp: "Neutral solutions have pH = 7; <7 is acidic and >7 is basic." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["matter", "evaporation"], q: "100 degC on the Kelvin temperature scale equals:", a: "373 K", w: ["173 K", "273 K", "100 K"], exp: "K =  degC + 273 => 100 + 273 = 373 K." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["light", "mirror", "lens"], q: "Which mirror is always used as a rear-view mirror in vehicles?", a: "Convex mirror", w: ["Concave mirror", "Plane mirror", "Parabolic mirror"], exp: "Convex mirrors give an erect, diminished image with a wider field of view." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["electricity", "ohm"], q: "The commercial unit of electrical energy (1 kWh) equals:", a: "3.6 x 106 J", w: ["3.6 x 10^3 J", "1000 J", "3600 J"], exp: "1 kWh = 1000 W x 3600 s = 3.6 x 106 Joules." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["life", "biology", "respiration"], q: "The breakdown of pyruvate to give CO2, water and energy takes place in:", a: "Mitochondria", w: ["Cytoplasm", "Chloroplast", "Nucleus"], exp: "Aerobic respiration occurs inside mitochondria." },
  { minCls: 9, maxCls: 10, sub: "science", tags: ["chemical", "precipitate"], q: "The white precipitate formed when BaCl2 reacts with Na2SO4 is:", a: "BaSO4", w: ["NaCl", "Ba(OH)2", "Na2S"], exp: "Double displacement forms insoluble white Barium Sulphate (BaSO4)." },

  // Social Science 8-10
  { minCls: 8, maxCls: 10, sub: "social", tags: ["nationalism", "europe", "history"], q: "Who hosted the Congress of Vienna in 1815?", a: "Duke Metternich", w: ["Giuseppe Mazzini", "Otto von Bismarck", "Napoleon Bonaparte"], exp: "Austrian Chancellor Duke Metternich hosted the Treaty of Vienna (1815)." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["nationalism", "europe", "napoleon"], q: "In which year was the Napoleonic Civil Code introduced?", a: "1804", w: ["1789", "1815", "1848"], exp: "The Civil Code of 1804 abolished birth-based privileges." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["nationalism", "germany"], q: "Who was the chief architect of German Unification (1871)?", a: "Otto von Bismarck", w: ["Garibaldi", "Count Cavour", "Kaiser William II"], exp: "Prussian Chief Minister Bismarck led German unification." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["india", "gandhi", "history"], q: "In which year did the Non-Cooperation Movement begin in India?", a: "1921", w: ["1915", "1930", "1942"], exp: "The Non-Cooperation-Khilafat Movement began in January 1921." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["economics", "money", "credit"], q: "In India, who issues currency notes on behalf of the Central Government?", a: "Reserve Bank of India (RBI)", w: ["State Bank of India", "NITI Aayog", "SEBI"], exp: "RBI has the sole legal authority to issue currency notes in India." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["geography", "soil", "resource"], q: "Black soil (Regur soil) is most suitable for growing which crop?", a: "Cotton", w: ["Tea", "Rice", "Jute"], exp: "Deccan trap black soil retains moisture and is ideal for cotton." },
  { minCls: 8, maxCls: 10, sub: "social", tags: ["civics", "power", "democracy"], q: "A system where power is divided between central and state governments is called:", a: "Federalism", w: ["Unitary rule", "Dictatorship", "Monarchy"], exp: "Federalism shares constitutional authority across tiers of government." },

  // Physics 11-12
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["electrostatics", "charge", "gauss"], q: "The SI unit of electric flux is:", a: "N.m^2/C", w: ["N/C", "C/m^2", "J/C"], exp: "Flux Phi = E.A has units (N/C).m^2 = N.m^2/C." },
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["electrostatics", "gauss", "shell"], q: "Inside a uniformly charged thin spherical shell, the electric field is:", a: "Zero", w: ["kq/r^2", "kq/R^2", "Infinite"], exp: "By Gauss's law, a Gaussian sphere inside encloses zero charge (q_enc = 0)." },
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["dipole", "electrostatics"], q: "Torque on an electric dipole p in a uniform electric field E is:", a: "p x E (pE sintheta)", w: ["p . E (pE costheta)", "Zero always", "qE"], exp: "Torque tau = pE sintheta tends to align the dipole with E." },
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["units", "dimension"], q: "What is the dimensional formula of Force?", a: "[M^1 L^1 T-^2]", w: ["[M^1 L^2 T-^2]", "[M^1 L^1 T-^1]", "[M^0 L^1 T-^2]"], exp: "Force = mass x acceleration => [M][L T-^2] = [M^1L^1T-^2]." },
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["optics", "wave"], q: "Splitting of white light into seven constituent colours is called:", a: "Dispersion", w: ["Diffraction", "Polarisation", "Interference"], exp: "Dispersion occurs because refractive index varies with wavelength." },
  { minCls: 11, maxCls: 12, sub: "physics", tags: ["current", "kirchhoff"], q: "Kirchhoff's Junction Rule (First Law) is based on conservation of:", a: "Electric Charge", w: ["Energy", "Momentum", "Mass"], exp: "Total current entering a junction equals total current leaving it (charge conservation)." },

  // Chemistry 11-12
  { minCls: 11, maxCls: 12, sub: "chem", tags: ["solution", "colligative", "raoult"], q: "Which colligative property is preferred to determine molar mass of polymers/proteins?", a: "Osmotic pressure", w: ["Elevation in boiling point", "Depression in freezing point", "Lowering of vapour pressure"], exp: "Osmotic pressure gives measurable magnitude even at room temperature for dilute macromolecular solutions." },
  { minCls: 11, maxCls: 12, sub: "chem", tags: ["solution", "raoult", "henry"], q: "According to Henry's Law, solubility of a gas in a liquid increases when:", a: "Partial pressure increases", w: ["Temperature increases sharply", "Pressure decreases", "Molar mass drops to zero"], exp: "p = K_H . x: higher gas pressure raises mole fraction dissolved." },
  { minCls: 11, maxCls: 12, sub: "chem", tags: ["mole", "avogadro"], q: "How many particles are present in 1 mole of any substance?", a: "6.022 x 10^23", w: ["6.022 x 10^22", "3.011 x 10^23", "1.602 x 10^-19"], exp: "Avogadro's constant N_A = 6.022 x 10^23 mol^-1." },
  { minCls: 11, maxCls: 12, sub: "chem", tags: ["kinetics", "rate"], q: "For a first-order reaction, half-life t1/2 is:", a: "Independent of initial concentration", w: ["Directly proportional to [R]0", "Inversely proportional to [R]0", "Always zero"], exp: "For 1st order: t1/2 = 0.693 / k, independent of [R]0." },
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

function generateHindiQuestions({ className, subject, chapterTopic, count }) {
  const clsNum = parseInt(String(className), 10) || 10;
  const subjectText = String(subject || "").toLowerCase();
  const topic = String(chapterTopic || "").toLowerCase();
  const isMath = subjectText.includes("math") || subjectText.includes("गणित");
  const isScience =
    subjectText.includes("science") ||
    subjectText.includes("physics") ||
    subjectText.includes("chem") ||
    subjectText.includes("bio") ||
    subjectText.includes("विज्ञान");
  const class10Quadratic = [
    ["समीकरण x^2 - 5x + 6 = 0 के मूल कौन-से हैं?", "2 और 3", ["1 और 6", "-2 और -3", "5 और 6"], "(x - 2)(x - 3) = 0, इसलिए मूल 2 और 3 हैं।"],
    ["x^2 - 7x + 12 के शून्यों का योग कितना है?", "7", ["12", "-7", "-12"], "द्विघात बहुपद ax^2 + bx + c के शून्यों का योग -b/a होता है।"],
    ["x^2 + 3x + 2 के शून्यों का गुणनफल कितना है?", "2", ["3", "-2", "-3"], "शून्यों का गुणनफल c/a = 2/1 = 2 है।"],
    ["यदि x^2 - 6x + k = 0 के दोनों मूल बराबर हैं, तो k कितना है?", "9", ["6", "12", "3"], "बराबर मूलों के लिए D = b^2 - 4ac = 0, इसलिए 36 - 4k = 0 और k = 9।"],
    ["x^2 - 4x + 4 = 0 के लिए D का मान कितना है?", "0", ["4", "8", "16"], "D = b^2 - 4ac = 16 - 16 = 0 है।"],
    ["2x^2 - 7x + 3 = 0 के मूल क्या हैं?", "3 और 1/2", ["2 और 3", "1 और 3/2", "-3 और -1/2"], "(2x - 1)(x - 3) = 0, इसलिए मूल 1/2 और 3 हैं।"],
    ["यदि x = 2, समीकरण x^2 - 5x + k = 0 का एक मूल है, तो k कितना है?", "6", ["4", "8", "10"], "x = 2 रखने पर 4 - 10 + k = 0, इसलिए k = 6।"],
    ["x^2 + 4x + 4 = 0 का दोहरा मूल क्या है?", "-2", ["2", "-4", "4"], "(x + 2)^2 = 0, इसलिए दोनों मूल -2 हैं।"],
    ["जिन मूलों का मान 2 और 3 है, उनका द्विघात बहुपद कौन-सा है?", "x^2 - 5x + 6", ["x^2 + 5x + 6", "x^2 - x + 6", "x^2 + x - 6"], "(x - 2)(x - 3) = x^2 - 5x + 6।"],
    ["यदि x^2 + 2x + 5 = 0 के लिए D ऋणात्मक है, तो इसके वास्तविक मूलों की संख्या कितनी है?", "0", ["1", "2", "3"], "D = 4 - 20 = -16 है, इसलिए कोई वास्तविक मूल नहीं है।"],
  ];
  const class10Math = [
    ...class10Quadratic,
    ["sin 30° का मान क्या है?", "1/2", ["1", "0", "sqrt(3)/2"], "समकोण त्रिभुज में sin 30° = 1/2 होता है।"],
    ["पहचान sin^2(theta) + cos^2(theta) का मान क्या है?", "1", ["0", "2", "-1"], "किसी भी कोण theta के लिए sin^2(theta) + cos^2(theta) = 1 है।"],
    ["समांतर श्रेणी 3, 7, 11, ... का 10th पद क्या है?", "39", ["33", "43", "30"], "a_n = a + (n - 1)d, इसलिए a_10 = 3 + 9 x 4 = 39।"],
    ["बिंदुओं (2, 3) और (5, 7) के बीच की दूरी कितनी है?", "5", ["4", "6", "7"], "दूरी = sqrt((5 - 2)^2 + (7 - 3)^2) = 5 है।"],
    ["बाहरी बिंदु से वृत्त पर कितनी स्पर्श रेखाएँ खींची जा सकती हैं?", "2", ["1", "3", "अनंत"], "वृत्त के बाहर के एक बिंदु से ठीक 2 स्पर्श रेखाएँ खींची जा सकती हैं।"],
    ["एक पासा फेंकने पर अभाज्य संख्या आने की प्रायिकता क्या है?", "1/2", ["1/3", "1/6", "2/3"], "अभाज्य परिणाम 2, 3 और 5 हैं; प्रायिकता 3/6 = 1/2 है।"],
  ];
  const class10Science = [
    ["हरे FeSO4 क्रिस्टल को गर्म करने पर कौन-सा लाल-भूरा पदार्थ बनता है?", "Fe2O3", ["FeO", "FeS", "Fe(OH)3"], "गर्म करने पर FeSO4 टूटकर Fe2O3, SO2 और SO3 बनाता है।"],
    ["पाइरूवेट से CO2, जल और ऊर्जा बनने की प्रक्रिया कोशिका के किस भाग में होती है?", "माइटोकॉन्ड्रिया", ["कोशिका द्रव्य", "क्लोरोप्लास्ट", "केंद्रक"], "ऑक्सीजन की मौजूदगी में पाइरूवेट का पूरा विघटन माइटोकॉन्ड्रिया में होता है।"],
    ["ओम के नियम के अनुसार 2 A धारा और 5 Ω प्रतिरोध पर V कितना होगा?", "10 V", ["2.5 V", "7 V", "20 V"], "V = I x R = 2 x 5 = 10 V।"],
    ["25°C पर शुद्ध जल का pH कितना होता है?", "7", ["0", "5.5", "14"], "25°C पर शुद्ध जल उदासीन होता है और उसका pH 7 है।"],
    ["वाहनों में पीछे का दृश्य देखने के लिए कौन-सा दर्पण लगाया जाता है?", "उत्तल दर्पण", ["अवतल दर्पण", "समतल दर्पण", "बेलनाकार दर्पण"], "उत्तल दर्पण बड़ा क्षेत्र दिखाता है और सीधा, छोटा प्रतिबिंब बनाता है।"],
    ["प्रकाश संश्लेषण के दौरान हरे पौधे वायु से कौन-सी गैस लेते हैं?", "CO2", ["O2", "N2", "H2"], "प्रकाश संश्लेषण में पौधे CO2 लेते हैं और O2 छोड़ते हैं।"],
    ["धातु और अम्ल की अभिक्रिया में सामान्यतः कौन-सी गैस निकलती है?", "H2", ["O2", "CO2", "N2"], "धातु अम्ल से अभिक्रिया करके लवण और H2 गैस बनाती है।"],
    ["गुर्दे की कार्यात्मक इकाई क्या कहलाती है?", "नेफ्रॉन", ["न्यूरॉन", "एल्विओलस", "विल्ली"], "नेफ्रॉन रक्त को छानकर मूत्र बनाने में मदद करता है।"],
    ["मानव हृदय में रक्त को शरीर की ओर ले जाने वाली मुख्य धमनी कौन-सी है?", "महाधमनी", ["फुफ्फुसीय शिरा", "वेना कावा", "केशिका"], "महाधमनी हृदय के बाएँ निलय से ऑक्सीजनयुक्त रक्त शरीर तक ले जाती है।"],
    ["एक संकर मटर के पौधे के F2 पीढ़ी में सामान्य लक्षण अनुपात क्या होता है?", "3:1", ["1:1", "1:2:1", "9:3:3:1"], "एक लक्षण के संकरण में F2 पीढ़ी का प्रभावी और अप्रभावी लक्षण अनुपात 3:1 होता है।"],
  ];
  const class10Chemistry = [
    ["हरे FeSO4 क्रिस्टल को गर्म करने पर कौन-सा लाल-भूरा पदार्थ बनता है?", "Fe2O3", ["FeO", "FeS", "Fe(OH)3"], "गर्म करने पर FeSO4 टूटकर Fe2O3, SO2 और SO3 बनाता है।"],
    ["25°C पर शुद्ध जल का pH कितना होता है?", "7", ["0", "5.5", "14"], "25°C पर शुद्ध जल उदासीन होता है और उसका pH 7 है।"],
    ["धातु और अम्ल की अभिक्रिया में सामान्यतः कौन-सी गैस निकलती है?", "H2", ["O2", "CO2", "N2"], "धातु अम्ल से अभिक्रिया करके लवण और H2 गैस बनाती है।"],
    ["लोहे पर जंग लगने के लिए मुख्य रूप से किनकी जरूरत होती है?", "O2 और H2O", ["N2 और H2", "CO2 और NaCl", "केवल O2"], "लोहे की सतह पर O2 और नमी की मौजूदगी में जंग लगती है।"],
    ["अम्लीय विलयन नीले लिटमस पत्र का रंग क्या करता है?", "लाल", ["हरा", "नीला", "पीला"], "अम्ल नीले लिटमस को लाल कर देता है।"],
    ["सोडियम हाइड्रॉक्साइड का सूत्र क्या है?", "NaOH", ["NaCl", "HCl", "Na2CO3"], "सोडियम हाइड्रॉक्साइड का रासायनिक सूत्र NaOH है।"],
    ["चिप्स के पैकेट में ऑक्सीकरण रोकने के लिए कौन-सी गैस भरी जाती है?", "N2", ["O2", "H2", "Cl2"], "N2 कम अभिक्रियाशील है और तेलों का ऑक्सीकरण धीमा करती है।"],
    ["जिस अभिक्रिया में ऑक्सीजन जुड़ती है, उसे क्या कहते हैं?", "ऑक्सीकरण", ["अपचयन", "उदासीनीकरण", "अवक्षेपण"], "किसी पदार्थ में ऑक्सीजन जुड़ना ऑक्सीकरण कहलाता है।"],
    ["अम्ल और क्षार की अभिक्रिया से सामान्यतः क्या बनता है?", "लवण और जल", ["धातु और ऑक्सीजन", "केवल हाइड्रोजन", "कार्बन और जल"], "अम्ल और क्षार की उदासीनीकरण अभिक्रिया से लवण और जल बनते हैं।"],
    ["CaO + H2O से कौन-सा पदार्थ बनता है?", "Ca(OH)2", ["CaCO3", "CaCl2", "CaSO4"], "कैल्शियम ऑक्साइड पानी से अभिक्रिया करके Ca(OH)2 बनाता है।"],
  ];
  const class10LifeProcesses = [
    ["पाइरूवेट से CO2, जल और ऊर्जा बनने की प्रक्रिया कोशिका के किस भाग में होती है?", "माइटोकॉन्ड्रिया", ["कोशिका द्रव्य", "क्लोरोप्लास्ट", "केंद्रक"], "ऑक्सीजन की मौजूदगी में पाइरूवेट का पूरा विघटन माइटोकॉन्ड्रिया में होता है।"],
    ["गुर्दे की कार्यात्मक इकाई क्या कहलाती है?", "नेफ्रॉन", ["न्यूरॉन", "एल्विओलस", "विल्ली"], "नेफ्रॉन रक्त को छानकर मूत्र बनाने में मदद करता है।"],
    ["मानव हृदय में कितने कक्ष होते हैं?", "4", ["2", "3", "5"], "मानव हृदय में 2 आलिंद और 2 निलय, कुल 4 कक्ष होते हैं।"],
    ["छोटी आंत में पचे हुए भोजन का अवशोषण मुख्य रूप से किससे होता है?", "रसांकुर", ["वायुकोष", "नेफ्रॉन", "पाचन एंजाइम"], "छोटी आंत की दीवार पर मौजूद रसांकुर अवशोषण का क्षेत्र बढ़ाते हैं।"],
    ["पौधों में जल और खनिज ऊपर ले जाने वाला ऊतक कौन-सा है?", "जाइलम", ["फ्लोएम", "एपिडर्मिस", "मेरिस्टेम"], "जाइलम जड़ों से जल और खनिज पौधे के अन्य भागों तक पहुँचाता है।"],
    ["पौधों में भोजन का परिवहन कौन-सा ऊतक करता है?", "फ्लोएम", ["जाइलम", "रंध्र", "मूल रोम"], "फ्लोएम पत्तियों में बने भोजन को पौधे के अन्य भागों तक पहुँचाता है।"],
    ["रक्त में ऑक्सीजन ले जाने वाला पदार्थ कौन-सा है?", "हीमोग्लोबिन", ["इंसुलिन", "पित्त", "प्लाज्मा लवण"], "लाल रक्त कोशिकाओं का हीमोग्लोबिन ऑक्सीजन से जुड़कर उसे ले जाता है।"],
    ["मानव शरीर में भोजन का पाचन कहाँ से शुरू होता है?", "मुख", ["आमाशय", "छोटी आंत", "बड़ी आंत"], "मुख में लार का एमाइलेज स्टार्च का पाचन शुरू करता है।"],
    ["फेफड़ों में गैसों का आदान-प्रदान कहाँ होता है?", "वायुकोष", ["श्वासनली", "स्वरयंत्र", "डायाफ्राम"], "फेफड़ों के वायुकोषों में O2 और CO2 का आदान-प्रदान होता है।"],
    ["प्रकाश संश्लेषण के लिए पौधे मुख्य रूप से कौन-सी गैस लेते हैं?", "CO2", ["O2", "N2", "H2"], "पौधे प्रकाश संश्लेषण में CO2 लेकर भोजन बनाते हैं और O2 छोड़ते हैं।"],
  ];
  const class10Electricity = [
    ["2 A धारा 5 Ω प्रतिरोध से गुजरती है। विभवांतर कितना होगा?", "10 V", ["2.5 V", "7 V", "20 V"], "ओम के नियम से V = I x R = 2 x 5 = 10 V।"],
    ["यदि 2 Ω और 3 Ω प्रतिरोध श्रेणीक्रम में हों, तो कुल प्रतिरोध कितना है?", "5 Ω", ["1 Ω", "6 Ω", "2.5 Ω"], "श्रेणीक्रम में कुल प्रतिरोध 2 + 3 = 5 Ω होता है।"],
    ["यदि 6 Ω और 3 Ω प्रतिरोध समानांतर क्रम में हों, तो कुल प्रतिरोध कितना है?", "2 Ω", ["9 Ω", "3 Ω", "18 Ω"], "1/R = 1/6 + 1/3 = 1/2, इसलिए R = 2 Ω।"],
    ["विद्युत शक्ति का सूत्र कौन-सा है?", "P = V x I", ["P = V + I", "P = V/I", "P = I - V"], "विद्युत शक्ति P, विभवांतर V और धारा I का गुणनफल है।"],
    ["1 kWh विद्युत ऊर्जा कितने J के बराबर है?", "3.6 x 10^6 J", ["3.6 x 10^3 J", "1000 J", "3600 J"], "1 kWh = 1000 W x 3600 s = 3.6 x 10^6 J।"],
    ["किसी तार का प्रतिरोध उसकी लंबाई बढ़ाने पर क्या होता है?", "बढ़ता है", ["घटता है", "शून्य हो जाता है", "नहीं बदलता"], "एक जैसे तार के लिए प्रतिरोध लंबाई के समानुपाती होता है।"],
    ["विद्युत धारा का SI मात्रक क्या है?", "A", ["V", "Ω", "W"], "विद्युत धारा का SI मात्रक A है।"],
    ["फ्यूज तार को परिपथ में कैसे जोड़ा जाता है?", "श्रेणीक्रम में", ["समानांतर क्रम में", "केवल बैटरी से", "केवल बल्ब से"], "फ्यूज को श्रेणीक्रम में जोड़ने से अधिक धारा पर पूरा परिपथ टूट जाता है।"],
    ["एक उपकरण 220 V पर 2 A धारा लेता है। उसकी शक्ति कितनी है?", "440 W", ["110 W", "222 W", "4400 W"], "P = V x I = 220 x 2 = 440 W।"],
    ["तापीय प्रभाव के कारण विद्युत धारा से कौन-सा उपकरण काम करता है?", "विद्युत इस्तरी", ["कंपास", "दूरबीन", "दर्पण"], "विद्युत इस्तरी में धारा से तार गर्म होता है और तापीय प्रभाव उपयोग होता है।"],
  ];
  const class9Math = [
    ["sqrt(2) कैसी संख्या है?", "अपरिमेय", ["प्राकृतिक", "पूर्ण", "परिमेय"], "sqrt(2) को दो पूर्णांकों के अनुपात में नहीं लिखा जा सकता।"],
    ["x^2 - 5x + 6 के शून्य कौन-से हैं?", "2 और 3", ["1 और 6", "-2 और -3", "5 और 6"], "(x - 2)(x - 3) = 0, इसलिए शून्य 2 और 3 हैं।"],
    ["2x + 3 = 11 हो, तो x का मान क्या है?", "4", ["3", "5", "7"], "2x = 8, इसलिए x = 4।"],
    ["त्रिभुज के तीनों कोणों का योग कितना होता है?", "180°", ["90°", "270°", "360°"], "किसी भी त्रिभुज के आंतरिक कोणों का योग 180° होता है।"],
    ["बिंदु (-3, 4) किस चतुर्थांश में है?", "द्वितीय", ["प्रथम", "तृतीय", "चतुर्थ"], "x ऋणात्मक और y धनात्मक है, इसलिए बिंदु द्वितीय चतुर्थांश में है।"],
    ["एक पासा फेंकने पर 4 से बड़ी संख्या आने की प्रायिकता क्या है?", "1/3", ["1/2", "1/6", "2/3"], "अनुकूल परिणाम 5 और 6 हैं, इसलिए प्रायिकता 2/6 = 1/3 है।"],
    ["समकोण त्रिभुज में कर्ण 13 cm और एक भुजा 5 cm है। दूसरी भुजा कितनी है?", "12 cm", ["8 cm", "10 cm", "18 cm"], "पाइथागोरस प्रमेय से दूसरी भुजा sqrt(13^2 - 5^2) = 12 cm है।"],
    ["वृत्त की परिधि का सूत्र कौन-सा है?", "2 x pi x r", ["pi x r^2", "4 x pi x r^2", "pi x d^2"], "वृत्त की परिधि 2 x pi x r होती है।"],
    ["एक आयत की लंबाई 12 cm और चौड़ाई 8 cm है। क्षेत्रफल कितना है?", "96 cm^2", ["40 cm^2", "20 cm^2", "48 cm^2"], "क्षेत्रफल = लंबाई x चौड़ाई = 12 x 8 = 96 cm^2।"],
    ["बहुपद 3x^2 + 2x - 1 की घात क्या है?", "2", ["1", "3", "0"], "बहुपद में चर की सबसे बड़ी घात 2 है।"],
  ];
  const class9Science = [
    ["किसी पदार्थ के कणों का अपने-आप फैलना क्या कहलाता है?", "प्रसरण", ["वाष्पीकरण", "गलन", "संघनन"], "कणों का अधिक सांद्रता से कम सांद्रता की ओर जाना प्रसरण है।"],
    ["किसी तत्व का परमाणु क्रमांक किसके बराबर होता है?", "प्रोटॉनों की संख्या", ["न्यूट्रॉनों की संख्या", "कक्षाओं की संख्या", "प्रोटॉन और न्यूट्रॉन का योग"], "परमाणु क्रमांक नाभिक में मौजूद प्रोटॉनों की संख्या बताता है।"],
    ["वेग की SI इकाई क्या है?", "m/s", ["m", "m/s^2", "kg m/s"], "वेग = दूरी / समय, इसलिए इसकी SI इकाई m/s है।"],
    ["बल का SI मात्रक क्या है?", "N", ["J", "W", "Pa"], "बल का SI मात्रक न्यूटन है, जिसे N से लिखते हैं।"],
    ["पृथ्वी की सतह पर गुरुत्वीय त्वरण का लगभग मान कितना है?", "9.8 m/s^2", ["4.9 m/s^2", "98 m/s^2", "0.98 m/s^2"], "पृथ्वी की सतह के पास g का मान लगभग 9.8 m/s^2 है।"],
    ["कोशिका में ऊर्जा बनाने का मुख्य काम कौन करता है?", "माइटोकॉन्ड्रिया", ["केंद्रक", "रिक्तिका", "कोशिका भित्ति"], "माइटोकॉन्ड्रिया कोशिकीय श्वसन से ऊर्जा उपलब्ध कराता है।"],
    ["पौधों में जल और खनिज ऊपर ले जाने वाला ऊतक कौन-सा है?", "जाइलम", ["फ्लोएम", "एपिडर्मिस", "मेरिस्टेम"], "जाइलम जड़ों से जल और खनिज पौधे के अन्य भागों तक पहुँचाता है।"],
    ["ध्वनि किस माध्यम में यात्रा नहीं कर सकती?", "निर्वात", ["जल", "वायु", "इस्पात"], "ध्वनि को चलने के लिए पदार्थ के कण चाहिए, इसलिए वह निर्वात में नहीं चलती।"],
    ["वाष्पीकरण से आसपास का तापमान सामान्यतः क्या होता है?", "कम", ["बढ़ता है", "अपरिवर्तित रहता है", "शून्य हो जाता है"], "वाष्पीकरण में ऊर्जा लगती है, जिससे आसपास ठंडक महसूस होती है।"],
    ["परमाणु के केंद्र में कौन-से कण होते हैं?", "प्रोटॉन और न्यूट्रॉन", ["केवल इलेक्ट्रॉन", "प्रोटॉन और इलेक्ट्रॉन", "केवल न्यूट्रॉन"], "परमाणु के नाभिक में प्रोटॉन और न्यूट्रॉन होते हैं।"],
  ];
  const middleMath = [
    ["एक आयत की लंबाई 12 cm और चौड़ाई 8 cm है। क्षेत्रफल कितना है?", "96 cm^2", ["40 cm^2", "20 cm^2", "48 cm^2"], "क्षेत्रफल = लंबाई x चौड़ाई = 12 x 8 = 96 cm^2।"],
    ["x + 7 = 19 हो, तो x का मान क्या है?", "12", ["26", "7", "19"], "दोनों ओर से 7 घटाने पर x = 12 मिलता है।"],
    ["एक त्रिभुज के कोण 60° और 70° हैं। तीसरा कोण कितना है?", "50°", ["40°", "60°", "70°"], "त्रिभुज के कोणों का योग 180° है, इसलिए तीसरा कोण 50° है।"],
    ["12 और 18 का महत्तम समापवर्तक कितना है?", "6", ["3", "9", "36"], "12 और 18 को विभाजित करने वाली सबसे बड़ी संख्या 6 है।"],
    ["3/4 + 1/4 का मान क्या है?", "1", ["1/2", "3/8", "2"], "समान हर होने पर अंश जोड़ते हैं: 3/4 + 1/4 = 1।"],
    ["एक वर्ग की भुजा 5 cm है। उसका परिमाप कितना है?", "20 cm", ["25 cm", "10 cm", "15 cm"], "वर्ग का परिमाप = 4 x भुजा = 4 x 5 = 20 cm।"],
    ["200 का 25% कितना है?", "50", ["25", "40", "75"], "200 x 25/100 = 50।"],
    ["एक पासा फेंकने पर 6 आने की प्रायिकता क्या है?", "1/6", ["1/2", "1/3", "5/6"], "पासे के 6 समान संभावित परिणामों में केवल एक परिणाम 6 है।"],
    ["यदि 2x = 18, तो x कितना है?", "9", ["8", "16", "36"], "दोनों ओर 2 से भाग देने पर x = 9 मिलता है।"],
    ["आयत की लंबाई 9 cm और चौड़ाई 4 cm है। परिमाप कितना है?", "26 cm", ["36 cm", "13 cm", "18 cm"], "परिमाप = 2 x (9 + 4) = 26 cm।"],
  ];
  const middleScience = [
    ["पौधे प्रकाश संश्लेषण में कौन-सी गैस लेते हैं?", "CO2", ["O2", "N2", "H2"], "हरे पौधे प्रकाश संश्लेषण के लिए CO2 लेते हैं और O2 छोड़ते हैं।"],
    ["बल का SI मात्रक क्या है?", "N", ["J", "W", "Pa"], "बल को न्यूटन में मापा जाता है और इसका संकेत N है।"],
    ["पानी का रासायनिक सूत्र क्या है?", "H2O", ["CO2", "O2", "NaCl"], "पानी के हर अणु में 2 हाइड्रोजन और 1 ऑक्सीजन परमाणु होता है।"],
    ["मानव शरीर में रक्त को पंप करने वाला अंग कौन-सा है?", "हृदय", ["फेफड़े", "गुर्दा", "यकृत"], "हृदय रक्त को पूरे शरीर में पंप करता है।"],
    ["ध्वनि किस माध्यम में यात्रा नहीं कर सकती?", "निर्वात", ["वायु", "जल", "इस्पात"], "ध्वनि को चलने के लिए पदार्थ के कण चाहिए, इसलिए वह निर्वात में नहीं चलती।"],
    ["पौधे भोजन बनाने के लिए किस ऊर्जा का उपयोग करते हैं?", "सूर्य का प्रकाश", ["ध्वनि ऊर्जा", "चुंबकीय ऊर्जा", "परमाणु ऊर्जा"], "प्रकाश संश्लेषण में पौधे सूर्य के प्रकाश की ऊर्जा का उपयोग करते हैं।"],
    ["कौन-सा पदार्थ सामान्य तापमान पर विद्युत का अच्छा चालक है?", "तांबा", ["रबर", "लकड़ी", "काँच"], "तांबा विद्युत का अच्छा चालक है और तारों में उपयोग होता है।"],
    ["लाल ग्रह किसे कहा जाता है?", "मंगल", ["शुक्र", "बृहस्पति", "बुध"], "मंगल की सतह पर लौह ऑक्साइड के कारण वह लाल दिखाई देता है।"],
    ["पदार्थ की वह अवस्था जिसका निश्चित आकार और आयतन होता है, कौन-सी है?", "ठोस", ["द्रव", "गैस", "प्लाज्मा"], "ठोस के कण पास-पास रहते हैं, इसलिए उसका आकार और आयतन निश्चित होता है।"],
    ["विटामिन C की कमी से कौन-सा रोग होता है?", "स्कर्वी", ["रिकेट्स", "बेरी-बेरी", "घेंघा"], "विटामिन C की कमी से स्कर्वी हो सकता है।"],
  ];
  const class9Social = [
    ["फ्रांसीसी क्रांति किस वर्ष शुरू हुई?", "1789", ["1776", "1815", "1848"], "फ्रांसीसी क्रांति 1789 में शुरू हुई।"],
    ["भारत में मानसून की वर्षा मुख्य रूप से किस मौसम में होती है?", "जून से सितंबर", ["जनवरी से मार्च", "अक्टूबर से दिसंबर", "फरवरी से अप्रैल"], "दक्षिण-पश्चिम मानसून से भारत में जून से सितंबर तक अधिक वर्षा होती है।"],
    ["लोकतंत्र में अंतिम निर्णय लेने का अधिकार किसके पास होना चाहिए?", "निर्वाचित प्रतिनिधियों के पास", ["सेना के पास", "राजा के पास", "धनी लोगों के पास"], "लोकतंत्र में नागरिकों द्वारा चुने गए प्रतिनिधि सरकार चलाते हैं।"],
    ["भारत का संविधान कब लागू हुआ?", "26 जनवरी 1950", ["15 अगस्त 1947", "26 नवंबर 1949", "2 अक्टूबर 1950"], "भारत का संविधान 26 जनवरी 1950 को लागू हुआ।"],
    ["पालमपुर में खेती के लिए भूमि का मुख्य संसाधन क्या है?", "भूमि", ["मुद्रा", "परिवहन", "बाजार"], "खेती में भूमि उत्पादन का एक मुख्य संसाधन है।"],
    ["भारत में सार्वभौमिक वयस्क मताधिकार का क्या अर्थ है?", "सभी वयस्क नागरिकों को वोट का अधिकार", ["केवल कर देने वालों को वोट", "केवल पुरुषों को वोट", "केवल सरकारी कर्मचारियों को वोट"], "वयस्क नागरिक धर्म, जाति या लिंग के भेद के बिना वोट दे सकते हैं।"],
    ["हिमालय किस प्रकार के पर्वत हैं?", "नवीन वलित पर्वत", ["ज्वालामुखी पर्वत", "अवशिष्ट पर्वत", "खंड पर्वत"], "हिमालय का निर्माण प्लेटों के टकराने से हुआ नवीन वलित पर्वतों के रूप में हुआ।"],
    ["मानव संसाधन का विकास मुख्य रूप से किससे होता है?", "शिक्षा और स्वास्थ्य", ["केवल खनन", "केवल व्यापार", "केवल मशीनों"], "शिक्षा और स्वास्थ्य से लोगों की क्षमता और उत्पादकता बढ़ती है।"],
    ["भारत में सर्वोच्च कानून कौन-सा है?", "संविधान", ["संसद का नियम", "राज्यपाल का आदेश", "नगरपालिका का नियम"], "भारत का संविधान देश का सर्वोच्च कानून है।"],
    ["प्राथमिक क्षेत्र में मुख्य रूप से कौन-सी गतिविधि आती है?", "कृषि", ["बैंकिंग", "परिवहन", "सॉफ्टवेयर सेवा"], "प्राथमिक क्षेत्र में प्राकृतिक संसाधनों से सीधे जुड़ी गतिविधियाँ, जैसे कृषि, आती हैं।"],
  ];
  const seniorMath = [
    ["i^2 का मान क्या है?", "-1", ["0", "1", "i"], "काल्पनिक इकाई i के लिए i^2 = -1 होता है।"],
    ["समांतर श्रेणी 2, 5, 8, ... का 10th पद क्या है?", "29", ["27", "30", "32"], "a_n = a + (n - 1)d = 2 + 9 x 3 = 29।"],
    ["गुणोत्तर श्रेणी 2, 6, 18, ... का 5th पद क्या है?", "162", ["54", "108", "486"], "a_n = ar^(n - 1) = 2 x 3^4 = 162।"],
    ["(1 + x)^5 के विस्तार में x^2 का गुणांक क्या है?", "10", ["5", "15", "20"], "द्विपद प्रमेय से x^2 का गुणांक 5C2 = 10 है।"],
    ["यदि f(x) = x^3, तो f'(x) क्या है?", "3x^2", ["x^2", "3x", "x^3"], "घात नियम से d(x^3)/dx = 3x^2 है।"],
    ["मैट्रिक्स [[1, 0], [0, 1]] किसका उदाहरण है?", "इकाई मैट्रिक्स", ["शून्य मैट्रिक्स", "विकर्ण शून्य मैट्रिक्स", "एक पंक्ति मैट्रिक्स"], "मुख्य विकर्ण पर 1 और बाकी जगह 0 वाला मैट्रिक्स इकाई मैट्रिक्स है।"],
    ["|[2, 3]; [1, 4]| का सारणिक कितना है?", "5", ["8", "11", "-5"], "2 x 4 - 3 x 1 = 5।"],
    ["वेक्टर (1, 2) और (3, 4) का बिंदु गुणनफल कितना है?", "11", ["10", "14", "7"], "बिंदु गुणनफल = 1 x 3 + 2 x 4 = 11।"],
    ["यदि f(x) = x^2, तो f'(3) कितना है?", "6", ["3", "9", "12"], "f'(x) = 2x, इसलिए f'(3) = 6।"],
    ["एक निष्पक्ष सिक्का 2 बार उछालने पर 2 चित आने की प्रायिकता क्या है?", "1/4", ["1/2", "1/3", "3/4"], "चार समान संभावित परिणामों में केवल एक में दोनों बार चित आता है।"],
  ];
  const seniorScience = [
    ["1 मोल पदार्थ में कणों की संख्या लगभग कितनी होती है?", "6.022 x 10^23", ["6.022 x 10^22", "3.011 x 10^23", "1.602 x 10^-19"], "एक मोल में आवोगाद्रो संख्या, लगभग 6.022 x 10^23 कण होते हैं।"],
    ["गैल्वैनिक सेल में ऑक्सीकरण किस इलेक्ट्रोड पर होता है?", "एनोड", ["कैथोड", "लवण सेतु", "विद्युत अपघट्य"], "एनोड पर इलेक्ट्रॉन निकलते हैं, इसलिए वहाँ ऑक्सीकरण होता है।"],
    ["DNA की नई शृंखला बनाने वाला एंजाइम कौन-सा है?", "DNA पॉलीमरेज़", ["RNA लिगेज", "एमाइलेज", "पेप्सिन"], "DNA पॉलीमरेज़ नए न्यूक्लियोटाइड जोड़कर DNA की शृंखला बनाता है।"],
    ["विद्युत फ्लक्स की SI इकाई क्या है?", "N m^2/C", ["N/C", "C/m^2", "J/C"], "विद्युत फ्लक्स = E x A, इसलिए SI इकाई N m^2/C है।"],
    ["एक समान आवेशित पतले गोलाकार खोल के अंदर विद्युत क्षेत्र कितना होता है?", "0", ["kq/r^2", "kq/R^2", "अनंत"], "गाउस के नियम के अनुसार खोल के अंदर घिरा कुल आवेश शून्य होता है।"],
    ["पहली कोटि की अभिक्रिया का अर्ध-आयुकाल किससे स्वतंत्र होता है?", "प्रारंभिक सांद्रता", ["तापमान", "दर स्थिरांक", "अभिक्रिया का प्रकार"], "पहली कोटि में t1/2 = 0.693/k होता है, इसलिए यह प्रारंभिक सांद्रता से स्वतंत्र है।"],
    ["DNA में कौन-सा क्षार RNA में यूरैसिल की जगह होता है?", "थाइमिन", ["एडेनिन", "ग्वानिन", "साइटोसिन"], "DNA में थाइमिन होता है, जबकि RNA में उसके स्थान पर यूरैसिल होता है।"],
    ["समान तापमान और दबाव पर समान आयतन वाली गैसों में क्या समान होता है?", "अणुओं की संख्या", ["द्रव्यमान", "घनत्व", "अणु का आकार"], "आवोगाद्रो के नियम के अनुसार समान परिस्थितियों में समान आयतन में अणुओं की संख्या समान होती है।"],
    ["pH = 2 वाला विलयन कैसा होता है?", "अम्लीय", ["क्षारीय", "उदासीन", "लवणीय"], "pH 7 से कम होने पर विलयन अम्लीय होता है।"],
    ["प्रकाश का निर्वात में वेग लगभग कितना है?", "3 x 10^8 m/s", ["3 x 10^6 m/s", "3 x 10^5 m/s", "3 x 10^10 m/s"], "निर्वात में प्रकाश का वेग लगभग 3 x 10^8 m/s है।"],
  ];
  const class10Social = [
    ["असहयोग आंदोलन भारत में किस वर्ष शुरू हुआ?", "1921", ["1915", "1930", "1942"], "गांधीजी के नेतृत्व में असहयोग आंदोलन 1921 में शुरू हुआ।"],
    ["भारत में मुद्रा नोट जारी करने का अधिकार किस संस्था के पास है?", "RBI", ["SBI", "SEBI", "नीति आयोग"], "भारतीय रिजर्व बैंक भारत में मुद्रा नोट जारी करता है।"],
    ["काली मिट्टी किस फसल के लिए विशेष रूप से उपयुक्त है?", "कपास", ["चाय", "जूट", "केसर"], "काली मिट्टी नमी रोकती है और कपास की खेती के लिए अच्छी होती है।"],
    ["केंद्र और राज्य सरकारों के बीच सत्ता का बँटवारा किस व्यवस्था की पहचान है?", "संघवाद", ["एकात्मक शासन", "राजतंत्र", "तानाशाही"], "संघवाद में संविधान केंद्र और राज्य सरकारों के बीच शक्तियाँ बाँटता है।"],
    ["भारत में नमक मार्च किस वर्ष हुआ?", "1930", ["1921", "1942", "1919"], "गांधीजी ने 1930 में नमक कानून के विरोध में दांडी मार्च किया।"],
    ["लोकतंत्र में सरकार चुनने का अधिकार किसे होता है?", "नागरिकों को", ["केवल सेना को", "राजा को", "न्यायालय को"], "लोकतंत्र में नागरिक चुनाव के माध्यम से प्रतिनिधि चुनते हैं।"],
    ["भारत का संविधान कब लागू हुआ?", "26 जनवरी 1950", ["15 अगस्त 1947", "26 नवंबर 1949", "2 अक्टूबर 1950"], "भारत का संविधान 26 जनवरी 1950 को लागू हुआ।"],
    ["कृषि और उद्योग के लिए संसाधनों का सावधानी से उपयोग क्यों जरूरी है?", "सतत विकास के लिए", ["केवल आयात बढ़ाने के लिए", "जनसंख्या घटाने के लिए", "कर समाप्त करने के लिए"], "सतत विकास वर्तमान जरूरतें पूरी करते हुए भविष्य के संसाधन बचाता है।"],
    ["बेल्जियम में सत्ता की साझेदारी का मुख्य उद्देश्य क्या था?", "भाषाई समुदायों के बीच तनाव घटाना", ["राजतंत्र वापस लाना", "चुनाव रोकना", "देश का विभाजन करना"], "बेल्जियम ने अलग-अलग भाषाई समुदायों को सत्ता में भागीदारी दी।"],
    ["उपभोक्ता को खरीदी गई वस्तु की रसीद क्यों रखनी चाहिए?", "शिकायत और प्रमाण के लिए", ["वस्तु का वजन बढ़ाने के लिए", "कर हटाने के लिए", "कीमत बदलने के लिए"], "रसीद खरीद और भुगतान का प्रमाण होती है।"],
  ];
  const class10Trig = [
    ["sin 30° का मान क्या है?", "1/2", ["1", "0", "sqrt(3)/2"], "समकोण त्रिभुज में sin 30° = 1/2 होता है।"],
    ["cos 60° का मान क्या है?", "1/2", ["1", "0", "sqrt(3)/2"], "cos 60° = 1/2 होता है।"],
    ["tan 45° का मान क्या है?", "1", ["0", "1/2", "sqrt(3)"], "tan 45° = 1 होता है।"],
    ["sin^2(theta) + cos^2(theta) का मान क्या है?", "1", ["0", "2", "-1"], "यह मूल त्रिकोणमितीय पहचान है।"],
    ["यदि sin(theta) = 3/5 और theta न्यून कोण है, तो cos(theta) क्या है?", "4/5", ["3/4", "5/4", "1/5"], "sin^2(theta) + cos^2(theta) = 1 से cos(theta) = 4/5 मिलता है।"],
    ["यदि tan(theta) = 1, तो theta का न्यून कोण मान क्या है?", "45°", ["30°", "60°", "90°"], "tan 45° = 1 होता है।"],
    ["sec(theta) किसके बराबर है?", "1/cos(theta)", ["1/sin(theta)", "sin(theta)/cos(theta)", "cos(theta)/sin(theta)"], "sec(theta), cos(theta) का व्युत्क्रम है।"],
    ["यदि cot(theta) = 3/4, तो tan(theta) कितना है?", "4/3", ["3/4", "7/4", "1"], "tan(theta) और cot(theta) एक-दूसरे के व्युत्क्रम हैं।"],
    ["sin 90° का मान क्या है?", "1", ["0", "1/2", "-1"], "sin 90° = 1 होता है।"],
    ["यदि sin(theta) = 1/2 और theta न्यून कोण है, तो theta क्या है?", "30°", ["45°", "60°", "90°"], "न्यून कोणों में sin 30° = 1/2 होता है।"],
  ];

  let bank;
  if (clsNum === 10 && isMath && topic.includes("trig")) {
    bank = class10Trig;
  } else if (clsNum === 10 && isMath && topic.includes("quad")) {
    bank = class10Quadratic;
  } else if (clsNum === 10 && isMath) {
    bank = class10Math;
  } else if (clsNum === 10 && isScience && /(chemical|reaction|acid|base|metal|chem)/.test(topic)) {
    bank = class10Chemistry;
  } else if (clsNum === 10 && isScience && /(life|bio|respir|nutrition|control|coordination)/.test(topic)) {
    bank = class10LifeProcesses;
  } else if (clsNum === 10 && isScience && /(electric|current|ohm|circuit)/.test(topic)) {
    bank = class10Electricity;
  } else if (clsNum === 10 && isScience) {
    bank = class10Science;
  } else if (clsNum === 10) {
    bank = class10Social;
  } else if (clsNum === 9 && isMath) {
    bank = class9Math;
  } else if (clsNum === 9 && isScience) {
    bank = class9Science;
  } else if (clsNum === 9) {
    bank = class9Social;
  } else if (clsNum >= 11 && isMath) {
    bank = seniorMath;
  } else if (clsNum >= 11 && isScience) {
    bank = seniorScience;
  } else if (isMath) {
    bank = clsNum <= 8 ? middleMath : class10Math;
  } else if (isScience) {
    bank = clsNum <= 8 ? middleScience : class10Science;
  } else {
    bank = clsNum <= 8 ? middleScience : clsNum >= 11 ? seniorScience : class10Social;
  }

  const questions = [];
  for (let index = 0; index < count; index += 1) {
    const [question, answer, wrongAnswers, explanation] = bank[index % bank.length];
    questions.push({
      question_text: toArabicNumerals(question),
      ...pickUniqueDistractors(toArabicNumerals(answer), wrongAnswers.map(toArabicNumerals)),
      explanation: toArabicNumerals(explanation),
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

  const seenText = new Set();
  const pool = [];

  const pushUnique = (q) => {
    const key = String(q.question_text).trim().toLowerCase();
    if (!seenText.has(key)) {
      seenText.add(key);
      pool.push({
        ...q,
        question_text: toArabicNumerals(q.question_text),
        option_a: toArabicNumerals(q.option_a),
        option_b: toArabicNumerals(q.option_b),
        option_c: toArabicNumerals(q.option_c),
        option_d: toArabicNumerals(q.option_d),
        explanation: toArabicNumerals(q.explanation),
      });
    }
  };

  if (aiRes?.questions?.length) {
    aiRes.questions.forEach(pushUnique);
  }

  if (medium === "Hindi") {
    generateHindiQuestions({ className, subject, chapterTopic, count: targetCount }).forEach(pushUnique);
  }

  // Prioritize topic-matched NCERT/Board MCQs
  const syllabusMatches = getSyllabusMatches({ className, subject, chapterTopic, medium });
  if (medium !== "Hindi") {
    syllabusMatches.forEach(pushUnique);
  }

  // Add fresh dynamically computed numerical/conceptual questions
  const parametric = generateParametricQuestions({
    className,
    subject,
    chapterTopic,
    needed: targetCount,
  });
  if (medium !== "Hindi") {
    parametric.forEach(pushUnique);
  }

  // Supplement with External Quiz API (OpenTDB) if still needing more variety
  if (medium !== "Hindi" && pool.length < targetCount) {
    const ext = await tryFetchExternalQuizApi({
      subject,
      count: targetCount - pool.length,
    });
    ext.forEach(pushUnique);
  }

  // English fallback questions must never leak into a Hindi-medium test.
  if (medium !== "Hindi" && pool.length < targetCount) {
    const broader = shuffleArray(SYLLABUS_MCQ_BANK).map((item) => ({
      question_text: item.q,
      ...pickUniqueDistractors(item.a, item.w),
      explanation: item.exp,
    }));
    broader.forEach(pushUnique);
  }

  let fillGuard = 0;
  while (pool.length < targetCount && fillGuard < 40) {
    fillGuard += 1;
    if (medium === "Hindi") {
      generateHindiQuestions({
        className,
        subject,
        chapterTopic,
        count: targetCount,
      }).forEach(pushUnique);
      if (pool.length >= targetCount) break;
      if (!String(subject || "").toLowerCase().includes("math")) break;
    }
    const r = randInt(2, 9) + fillGuard;
    const bCoef = 2 * r;
    const k = r * r;
    if (medium === "Hindi") {
      pushUnique({
        question_text: `x^2 + ${bCoef}x + k = 0 के बराबर मूल हों, तो k का मान क्या है?`,
        ...pickUniqueDistractors(String(k), [String(k + r), String(bCoef), String(r)]),
        explanation: `बराबर मूलों के लिए D = 0, इसलिए k = ${k} है।`,
      });
      continue;
    }
    pushUnique({
      question_text: `[${subject} • ${chapterTopic}] For equal roots of x^2 + ${bCoef}x + k = 0, k equals:`,
      ...pickUniqueDistractors(String(k), [String(k + r), String(bCoef), String(r)]),
      explanation: `For equal roots, D = 0 so k = ${k}.`,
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

