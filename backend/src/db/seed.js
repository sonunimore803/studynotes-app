import bcrypt from "bcryptjs";
import { env } from "../config/env.js";
import { getDb, withTransaction } from "./connection.js";
import { initSchema, VALID_CLASSES } from "./schema.js";
import { generateSampleStudyPdf } from "../services/pdfGenerator.js";
import { backfillDiskPdfsToDatabase, savePermanentPdf } from "../services/storageService.js";
import { isStrongPassword } from "../utils/validation.js";

const CLASS_DESCRIPTIONS = {
  "5th": "Foundation Maths, Science, English & Social Studies Notes + Key Questions",
  "6th": "NCERT Concept Notes, Solved Exercises & Exam Questions for Class 6th",
  "7th": "Complete Chapter Notes & Important Practice Questions for Class 7th",
  "8th": "Middle School Board Prep Notes, Formulas & Question Bank for Class 8th",
  "9th": "High School Foundation Notes, Theorems & Chapter Questions for Class 9th",
  "10th": "Complete Board Exam Chapter Notes, PYQs & Mock Tests for Class 10th",
  "11th": "PCM, PCB & Commerce Core Chapter Notes & Question Bank for Class 11th",
  "12th": "Class 12th Board Exam Master Notes, Derivations, PYQs & Mock Tests",
};

const SEED_NOTES_BLUEPRINTS = [
  // Class 10th (rich multi-subject)
  {
    class_name: "10th",
    subject: "Mathematics",
    chapter_number: 1,
    chapter_title: "Real Numbers & Euclid's Division",
    content_type: "chapter_notes",
    title: "Real Numbers — Complete Revision Notes & Theorems",
    description: "Fundamental Theorem of Arithmetic, HCF/LCM formulas, irrationality proofs.",
    sections: [
      {
        heading: "Fundamental Theorem of Arithmetic",
        points: [
          "Every composite number can be expressed (factorised) as a product of primes, and this factorisation is unique, apart from the order in which the prime factors occur.",
          "For any two positive integers a and b: HCF(a, b) x LCM(a, b) = a x b.",
          "Note: This product identity holds strictly for two numbers, not automatically for three numbers.",
        ],
        callout: "HCF(a, b) x LCM(a, b) = a x b  |  Check last digit 0 requires factors (2 x 5).",
      },
      {
        heading: "Proving Irrationality (3-Mark Board Standard)",
        points: [
          "Assume the given number (e.g., sqrt(2), sqrt(3), sqrt(5)) is rational and express it as p/q in lowest terms (gcd(p, q) = 1, q != 0).",
          "Square both sides and show prime p divides a^2, hence p divides a (Theorem 1.3).",
          "Arrive at a contradiction that p and q share a common factor, concluding the number is irrational.",
        ],
      },
    ],
  },
  {
    class_name: "10th",
    subject: "Mathematics",
    chapter_number: 1,
    chapter_title: "Real Numbers & Euclid's Division",
    content_type: "board_questions",
    title: "Real Numbers — Top 15 Important Board Questions (With Solutions)",
    description: "Repeated CBSE & State Board 2-mark, 3-mark, and case-based PYQs.",
    sections: [
      {
        heading: "Most Repeated 3-Mark & 5-Mark Board Questions",
        points: [
          "Q1. Prove that 3 + 2*sqrt(5) is irrational, given that sqrt(5) is irrational. [CBSE 2023, 2024]",
          "Q2. Check whether 6^n can end with the digit 0 for any natural number n. [CBSE 2022]",
          "Q3. Find the largest number which divides 245 and 1029 leaving remainder 5 in each case. (Hint: HCF(240, 1024) = 16).",
          "Q4. Three bells toll at intervals of 9, 12, and 15 minutes. If they start together, after how many minutes will they toll together again? (LCM = 180 mins).",
        ],
        callout: "Board Marking Tip: Always write 'Let p and q be co-prime integers, q != 0' for full 3/3 marks.",
      },
    ],
  },
  {
    class_name: "10th",
    subject: "Mathematics",
    chapter_number: 2,
    chapter_title: "Quadratic Equations",
    content_type: "chapter_notes",
    title: "Quadratic Equations — Formula Sheet & Nature of Roots",
    description: "Factorisation, Quadratic Formula, Discriminant (D = b^2 - 4ac) & word problems.",
    sections: [
      {
        heading: "Standard Form & Discriminant Analysis",
        points: [
          "Standard quadratic equation: ax^2 + bx + c = 0, where a != 0 and a, b, c are real numbers.",
          "Quadratic Formula (Sridharacharya): x = (-b +/- sqrt(b^2 - 4ac)) / (2a).",
          "Discriminant D = b^2 - 4ac determines nature of roots: D > 0 (two distinct real roots), D = 0 (two equal real roots), D < 0 (no real roots).",
        ],
        callout: "For equal roots, immediately substitute D = b^2 - 4ac = 0 in k-value board problems.",
      },
    ],
  },
  {
    class_name: "10th",
    subject: "Mathematics",
    chapter_number: 2,
    chapter_title: "Quadratic Equations",
    content_type: "board_questions",
    title: "Quadratic Equations — High-Yield Board Questions",
    description: "Speed-distance boat problems, k-value equal roots questions, and age problems.",
    sections: [
      {
        heading: "5-Mark Word Problems & D=0 Questions",
        points: [
          "Q1. Find the value(s) of k for which kx(x - 2) + 6 = 0 has two equal roots. (Ans: k = 6).",
          "Q2. A motorboat whose speed is 18 km/h in still water takes 1 hour more to go 24 km upstream than downstream. Find stream speed. (Ans: 6 km/h).",
          "Q3. A train travels 360 km at uniform speed; if speed were 5 km/h more, it takes 1 hr less. Find original speed. (Ans: 40 km/h).",
        ],
      },
    ],
  },
  {
    class_name: "10th",
    subject: "Science",
    chapter_number: 1,
    chapter_title: "Chemical Reactions & Equations",
    content_type: "chapter_notes",
    title: "Chemical Reactions — Types, Balancing & Redox Notes",
    description: "Combination, decomposition, displacement, double displacement, oxidation & rancidity.",
    sections: [
      {
        heading: "Five Core Types of Chemical Reactions",
        points: [
          "Combination: Two or more reactants form a single product (e.g., CaO + H2O -> Ca(OH)2 + Heat).",
          "Thermal / Electrolytic / Photolytic Decomposition: CaCO3 -> CaO + CO2; 2AgCl (sunlight) -> 2Ag + Cl2.",
          "Displacement & Double Displacement: Fe + CuSO4 -> FeSO4 + Cu; Na2SO4 + BaCl2 -> BaSO4 (white ppt) + 2NaCl.",
        ],
        callout: "Remember: All decomposition reactions are endothermic; respiration is exothermic.",
      },
    ],
  },
  {
    class_name: "10th",
    subject: "Science",
    chapter_number: 1,
    chapter_title: "Chemical Reactions & Equations",
    content_type: "board_questions",
    title: "Chemical Reactions — Board Exam Important Questions",
    description: "Colour-change observations, balanced equations, and activity-based board questions.",
    sections: [
      {
        heading: "Activity & Observation Board Questions",
        points: [
          "Q1. Why does the blue colour of copper sulphate solution fade when an iron nail is dipped in it?",
          "Q2. Write balanced equations for thermal decomposition of Ferrous Sulphate (green -> reddish-brown Fe2O3 + SO2 + SO3).",
          "Q3. Why are chips packets flushed with Nitrogen gas? Explain rancidity.",
        ],
      },
    ],
  },
  {
    class_name: "10th",
    subject: "Social Science",
    chapter_number: 1,
    chapter_title: "The Rise of Nationalism in Europe",
    content_type: "chapter_notes",
    title: "Nationalism in Europe — Timeline & Key Concepts",
    description: "French Revolution, Napoleonic Code 1804, Treaty of Vienna 1815, Unification of Germany & Italy.",
    sections: [
      {
        heading: "Must-Remember Dates & Makers",
        points: [
          "1804: Napoleonic Civil Code abolished privileges based on birth and established equality before law.",
          "1815: Treaty of Vienna hosted by Austrian Chancellor Duke Metternich restored conservative monarchies.",
          "1871: Unification of Germany completed under Otto von Bismarck; Kaiser William I proclaimed Emperor.",
        ],
      },
    ],
  },
  {
    class_name: "10th",
    subject: "Social Science",
    chapter_number: 1,
    chapter_title: "The Rise of Nationalism in Europe",
    content_type: "board_questions",
    title: "Nationalism in Europe — 3 & 5 Mark Board Questions",
    description: "Long-answer board questions with structured bullet points for full marks.",
    sections: [
      {
        heading: "Expected Board Questions",
        points: [
          "Q1. Describe the steps taken by French revolutionaries to create a sense of collective identity.",
          "Q2. Explain the process of German unification in 5 clear points.",
          "Q3. How did culture (Romanticism, folk songs, language) play a vital role in creating nationalism?",
        ],
      },
    ],
  },
  {
    class_name: "10th",
    subject: "English",
    chapter_number: 1,
    chapter_title: "A Letter to God & Grammar Essentials",
    content_type: "chapter_notes",
    title: "First Flight Ch.1 + Tenses & Modals Quick Guide",
    description: "Theme, character sketch of Lencho, irony analysis & board grammar rules.",
    sections: [
      {
        heading: "Key Literary Points",
        points: [
          "Central Theme: Unshakable faith of a simple farmer versus subtle situational irony.",
          "Character Sketch of Lencho: Hardworking ('ox of a man'), deeply faithful, yet naive in doubting the helpful postmaster.",
        ],
      },
    ],
  },
  // Class 12th
  {
    class_name: "12th",
    subject: "Physics",
    chapter_number: 1,
    chapter_title: "Electric Charges and Fields",
    content_type: "chapter_notes",
    title: "Electrostatics Ch.1 — Gauss's Law & Dipole Derivations",
    description: "Coulomb's law, electric field on axial/equatorial line, flux & Gauss theorem applications.",
    sections: [
      {
        heading: "Core Formulas & Vector Relations",
        points: [
          "Coulomb's Law: F = (1 / 4*pi*eps0) * (q1*q2 / r^2). Quantisation: q = +/- ne.",
          "Electric Field due to Dipole: E_axial = 2kp / r^3; E_equatorial = kp / r^3 (for r >> a).",
          "Gauss's Law: Closed surface integral E.dA = q_enclosed / eps0.",
        ],
        callout: "Derive infinite line charge E = lambda / (2*pi*eps0*r) and infinite sheet E = sigma / (2*eps0).",
      },
    ],
  },
  {
    class_name: "12th",
    subject: "Physics",
    chapter_number: 1,
    chapter_title: "Electric Charges and Fields",
    content_type: "board_questions",
    title: "Electrostatics — Top 12th Board Derivations & PYQs",
    description: "5-mark derivations, numericals on electric flux through a cube, and dipole torque.",
    sections: [
      {
        heading: "High-Probability Board Questions",
        points: [
          "Q1. State Gauss's theorem and derive electric field intensity due to a uniformly charged thin spherical shell (outside & inside).",
          "Q2. Derive expression for torque on an electric dipole in a uniform electric field: tau = pE sin(theta).",
          "Q3. Two point charges +4q and +q are placed distance l apart. Where should a third charge be placed for equilibrium?",
        ],
      },
    ],
  },
  {
    class_name: "12th",
    subject: "Chemistry",
    chapter_number: 2,
    chapter_title: "Solutions",
    content_type: "chapter_notes",
    title: "Solutions — Raoult's Law & Colligative Properties",
    description: "Molarity, Molality, Henry's Law, Azeotropes, Osmotic Pressure & Van't Hoff factor.",
    sections: [
      {
        heading: "Colligative Properties Summary",
        points: [
          "Relative Lowering of Vapour Pressure: (p0 - p) / p0 = i * x2.",
          "Elevation in Boiling Point: dTb = i * Kb * m  |  Depression in Freezing Point: dTf = i * Kf * m.",
          "Osmotic Pressure: pi = i * C * R * T (best method for molar mass of polymers/proteins).",
        ],
      },
    ],
  },
  // Class 5th, 6th, 7th, 8th, 9th, 11th coverage
  {
    class_name: "5th",
    subject: "Mathematics",
    chapter_number: 1,
    chapter_title: "Large Numbers & Operations",
    content_type: "chapter_notes",
    title: "Place Value (Indian & International) — Easy Notes",
    description: "Crores vs Millions chart, rounding off, and Roman numerals.",
    sections: [
      {
        heading: "Indian vs International Place Value",
        points: [
          "1 Lakh = 100 Thousand (1,00,000); 1 Crore = 10 Million (1,00,00,000).",
          "Roman Numerals Rules: I=1, V=5, X=10, L=50, C=100, D=500, M=1000.",
        ],
      },
    ],
  },
  {
    class_name: "5th",
    subject: "Mathematics",
    chapter_number: 1,
    chapter_title: "Large Numbers & Operations",
    content_type: "board_questions",
    title: "Large Numbers — Exam Practice Worksheet",
    description: "Important school exam questions with step-by-step answers.",
    sections: [
      {
        heading: "Practice Questions",
        points: [
          "Q1. Write 4,56,78,901 in words using both Indian and International systems.",
          "Q2. Find the difference between place value and face value of 7 in 8,74,520.",
        ],
      },
    ],
  },
  {
    class_name: "6th",
    subject: "Science",
    chapter_number: 1,
    chapter_title: "Components of Food",
    content_type: "chapter_notes",
    title: "Components of Food — Nutrients & Deficiency Diseases",
    description: "Carbohydrates, proteins, fats, vitamins, minerals & balanced diet chart.",
    sections: [
      {
        heading: "Nutrients & Tests",
        points: [
          "Starch Test: Add dilute iodine solution -> blue-black colour confirms starch.",
          "Protein Test: Copper sulphate + caustic soda -> violet colour confirms protein.",
        ],
      },
    ],
  },
  {
    class_name: "7th",
    subject: "Science",
    chapter_number: 1,
    chapter_title: "Nutrition in Plants",
    content_type: "chapter_notes",
    title: "Nutrition in Plants — Photosynthesis & Modes",
    description: "Autotrophic, heterotrophic, insectivorous plants & nitrogen fixation by Rhizobium.",
    sections: [
      {
        heading: "Photosynthesis Equation",
        points: [
          "6CO2 + 6H2O --(Sunlight, Chlorophyll)--> C6H12O6 + 6O2.",
          "Symbiosis: Lichens (Alga + Fungus) and Rhizobium bacteria in leguminous plant roots.",
        ],
      },
    ],
  },
  {
    class_name: "8th",
    subject: "Mathematics",
    chapter_number: 1,
    chapter_title: "Rational Numbers",
    content_type: "chapter_notes",
    title: "Rational Numbers — Properties & Number Line",
    description: "Closure, commutativity, associativity, additive & multiplicative inverses.",
    sections: [
      {
        heading: "Key Algebraic Properties",
        points: [
          "Additive identity is 0; Multiplicative identity is 1.",
          "Distributivity: a(b + c) = ab + ac holds for all rational numbers.",
        ],
      },
    ],
  },
  {
    class_name: "8th",
    subject: "Mathematics",
    chapter_number: 1,
    chapter_title: "Rational Numbers",
    content_type: "board_questions",
    title: "Rational Numbers — Important School & Board Questions",
    description: "Selected 2-mark & 3-mark questions for Class 8th final exams.",
    sections: [
      {
        heading: "Solved Practice Set",
        points: [
          "Q1. Find 5 rational numbers between -2/5 and 1/2.",
          "Q2. Verify -( -x ) = x for x = -13/17.",
        ],
      },
    ],
  },
  {
    class_name: "9th",
    subject: "Science",
    chapter_number: 1,
    chapter_title: "Matter in Our Surroundings",
    content_type: "chapter_notes",
    title: "Matter in Our Surroundings — States & Evaporation",
    description: "Latent heat of fusion & vaporisation, Kelvin-Celsius conversion & cooling by evaporation.",
    sections: [
      {
        heading: "Temperature Conversion & Latent Heat",
        points: [
          "Kelvin = Celsius + 273.15 (approx 273). Boiling point of water = 100 C = 373 K.",
          "Evaporation causes cooling because high-energy surface particles absorb latent heat from surroundings.",
        ],
      },
    ],
  },
  {
    class_name: "11th",
    subject: "Physics",
    chapter_number: 2,
    chapter_title: "Units and Measurements",
    content_type: "chapter_notes",
    title: "Units & Dimensional Analysis — Complete Notes",
    description: "SI base units, dimensional formulas, principle of homogeneity & significant figures.",
    sections: [
      {
        heading: "Dimensional Analysis Applications",
        points: [
          "1. Checking dimensional consistency of physical equations.",
          "2. Deducing relation among physical quantities and unit conversion (n1*u1 = n2*u2).",
        ],
      },
    ],
  },
];

const SEED_TESTS = [
  {
    class_name: "10th",
    subject: "Mathematics",
    title: "Class 10th Maths — Real Numbers & Quadratics Mock Test",
    description: "Board-pattern MCQs covering HCF/LCM, irrationality, and discriminant rules.",
    duration_minutes: 10,
    allow_untimed_mode: 1,
    marks_per_question: 1,
    negative_marks: 0,
    questions: [
      {
        question_text: "If HCF(26, 91) = 13, what is LCM(26, 91)?",
        option_a: "182",
        option_b: "169",
        option_c: "2366",
        option_d: "91",
        correct_option: "A",
        explanation: "LCM = (26 × 91) / HCF = (26 × 91) / 13 = 2 × 91 = 182.",
      },
      {
        question_text: "For which value of k does x² + 4x + k = 0 have two equal real roots?",
        option_a: "k = 2",
        option_b: "k = 4",
        option_c: "k = 8",
        option_d: "k = 16",
        correct_option: "B",
        explanation: "For equal roots, D = b² − 4ac = 0 => 4² − 4(1)(k) = 0 => 16 = 4k => k = 4.",
      },
      {
        question_text: "The product of a non-zero rational number and an irrational number is always:",
        option_a: "Rational",
        option_b: "Irrational",
        option_c: "Zero",
        option_d: "An Integer",
        correct_option: "B",
        explanation: "Multiplying any non-zero rational number by an irrational number always yields an irrational number.",
      },
      {
        question_text: "Which prime factors must be present in the prime factorisation of a number ending in 0?",
        option_a: "2 and 3",
        option_b: "3 and 5",
        option_c: "2 and 5",
        option_d: "5 and 7",
        correct_option: "C",
        explanation: "Any number ending with digit 0 is divisible by 10 = 2 × 5, so both 2 and 5 must be prime factors.",
      },
      {
        question_text: "If the discriminant D of a quadratic equation is −12, the roots are:",
        option_a: "Two distinct real roots",
        option_b: "Two equal real roots",
        option_c: "No real roots",
        option_d: "One positive and one zero root",
        correct_option: "C",
        explanation: "Whenever D < 0, the expression under the square root in the quadratic formula is negative, so there are no real roots.",
      },
    ],
  },
  {
    class_name: "10th",
    subject: "Science",
    title: "Class 10th Science — Chemical Reactions Rapid Quiz",
    description: "Test your concepts on reaction types, colour changes, and redox chemistry.",
    duration_minutes: 0,
    allow_untimed_mode: 1,
    marks_per_question: 2,
    negative_marks: 0,
    questions: [
      {
        question_text: "Heating ferrous sulphate crystals (FeSO₄·7H₂O) produces which reddish-brown solid?",
        option_a: "FeO",
        option_b: "Fe₂O₃",
        option_c: "FeS",
        option_d: "Fe(OH)₃",
        correct_option: "B",
        explanation: "2FeSO₄(s) --heat--> Fe₂O₃(s) + SO₂(g) + SO₃(g). Ferric oxide (Fe₂O₃) is reddish-brown.",
      },
      {
        question_text: "Which gas is flushed inside bags of potato chips to prevent rancidity?",
        option_a: "Oxygen",
        option_b: "Carbon dioxide",
        option_c: "Nitrogen",
        option_d: "Hydrogen",
        correct_option: "C",
        explanation: "Nitrogen is an unreactive antioxidant gas that prevents oxidation of fats and oils (rancidity).",
      },
      {
        question_text: "In the reaction CuO + H₂ → Cu + H₂O, which substance is reduced?",
        option_a: "H₂",
        option_b: "CuO",
        option_c: "H₂O",
        option_d: "None",
        correct_option: "B",
        explanation: "CuO loses oxygen to form Cu, so CuO is reduced while H₂ is oxidised to H₂O.",
      },
      {
        question_text: "The white precipitate formed when BaCl₂ reacts with Na₂SO₄ is:",
        option_a: "NaCl",
        option_b: "BaSO₄",
        option_c: "Ba(OH)₂",
        option_d: "Na₂S",
        correct_option: "B",
        explanation: "Double displacement reaction forms insoluble white Barium Sulphate (BaSO₄) precipitate.",
      },
    ],
  },
  {
    class_name: "12th",
    subject: "Physics",
    title: "Class 12th Physics — Electrostatics & Gauss Law Test",
    description: "Timed board-standard MCQ check for Class 12th Physics Chapter 1.",
    duration_minutes: 10,
    allow_untimed_mode: 1,
    marks_per_question: 1,
    negative_marks: 0,
    questions: [
      {
        question_text: "The SI unit of electric flux is:",
        option_a: "N·m²/C",
        option_b: "N/C",
        option_c: "C/m²",
        option_d: "V/m",
        correct_option: "A",
        explanation: "Electric flux Φ = E·A, so unit is (N/C) × m² = N·m²/C (also equal to V·m).",
      },
      {
        question_text: "An electric dipole placed in a uniform electric field experiences:",
        option_a: "Both net force and torque always",
        option_b: "Zero net force, possible torque",
        option_c: "Net force only, zero torque",
        option_d: "Neither force nor torque ever",
        correct_option: "B",
        explanation: "Forces +qE and −qE are equal and opposite so net force is zero, while torque τ = pE sinθ acts unless θ = 0° or 180°.",
      },
      {
        question_text: "Inside a uniformly charged thin spherical shell, the electric field intensity is:",
        option_a: "kq/r²",
        option_b: "Zero",
        option_c: "Constant non-zero",
        option_d: "Infinite",
        correct_option: "B",
        explanation: "By Gauss's Law, a Gaussian sphere inside the shell encloses zero charge (q_enc = 0), hence E = 0.",
      },
    ],
  },
  {
    class_name: "8th",
    subject: "Mathematics",
    title: "Class 8th Maths — Rational Numbers Check",
    description: "Practice properties, identities, and rational number comparisons.",
    duration_minutes: 10,
    allow_untimed_mode: 1,
    marks_per_question: 1,
    negative_marks: 0,
    questions: [
      {
        question_text: "What is the multiplicative inverse of −5/8?",
        option_a: "5/8",
        option_b: "8/5",
        option_c: "−8/5",
        option_d: "1",
        correct_option: "C",
        explanation: "(−5/8) × (−8/5) = 1, so the multiplicative inverse (reciprocal) is −8/5.",
      },
      {
        question_text: "Which number is the additive identity for rational numbers?",
        option_a: "1",
        option_b: "−1",
        option_c: "0",
        option_d: "10",
        correct_option: "C",
        explanation: "Adding 0 to any rational number keeps it unchanged: a + 0 = a.",
      },
    ],
  },
];

export async function runSeed() {
  await initSchema();
  const db = getDb();
  const now = new Date().toISOString();

  // 1. Default App Settings (only insert if missing so admin updates are preserved!)
  const defaultSettings = {
    brand_name: "StudyNotes",
    domain: "studynotes.space",
    academic_session: "SESSION 2026-27",
    default_class_price: "49",
    validity_days: "365",
    support_phone: "+91 98765 43210",
    support_whatsapp: "919876543210",
    support_email: "support@studynotes.space",
    support_hours: "Mon–Sat, 9:00 AM – 8:00 PM IST",
    hero_tagline: "Board-Ready Notes & High-Yield Questions for Classes 5th to 12th",
  };
  for (const [key, value] of Object.entries(defaultSettings)) {
    await db.run(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO NOTHING`,
      [key, value, now]
    );
  }

  // 2. Class Pricing (5th - 12th)
  for (const cls of VALID_CLASSES) {
    await db.run(
      `INSERT INTO class_pricing (class_name, custom_price_inr, validity_days, description, is_active, updated_at)
       VALUES (?, NULL, 365, ?, 1, ?)
       ON CONFLICT (class_name) DO NOTHING`,
      [cls, CLASS_DESCRIPTIONS[cls] || "", now]
    );
  }

  // 3. Seed Admin ONLY if no admin exists yet (preserves custom admin password!)
  const existingAdmin = await db.get(
    "SELECT id, password_hash FROM users WHERE role = 'admin' LIMIT 1"
  );
  const configuredProductionAdminPassword =
    isStrongPassword(env.seedAdminPassword) &&
    env.seedAdminPassword !== "Admin@StudyNotes2026";
  if (!existingAdmin) {
    if (env.isProd && !configuredProductionAdminPassword) {
      throw new Error(
        "Set SEED_ADMIN_PASSWORD to a unique 12+ character password with uppercase, lowercase, a number, and a symbol before initializing the production admin."
      );
    }
    const adminHash = bcrypt.hashSync(env.seedAdminPassword, 10);
    await db.run(
      `INSERT INTO users (full_name, email, phone, password_hash, role, target_class, heard_from, onboarding_completed, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', '12th', 'Other', 1, 1, ?, ?)`,
      ["StudyNotes Admin", env.seedAdminEmail.toLowerCase(), "9999000011", adminHash, now, now]
    );
  } else if (
    env.isProd &&
    bcrypt.compareSync("Admin@StudyNotes2026", existingAdmin.password_hash)
  ) {
    if (!configuredProductionAdminPassword) {
      throw new Error(
        "The production admin still uses the default seed password. Set a unique strong SEED_ADMIN_PASSWORD to rotate it before startup."
      );
    }
    await db.run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [
      bcrypt.hashSync(env.seedAdminPassword, 10),
      now,
      existingAdmin.id,
    ]);
  }

  // 4. Promo / Offer Codes
  const existingPromoRow = await db.get("SELECT COUNT(*) AS cnt FROM promo_codes");
  if (Number(existingPromoRow?.cnt || 0) === 0) {
    const promoSql = `INSERT INTO promo_codes (code, description, discount_type, discount_value, max_uses, used_count, applicable_class, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`;
    await db.run(promoSql, ["WELCOME10", "₹10 instant welcome discount for new students", "flat", 10, 500, 14, null, now]);
    await db.run(promoSql, ["BOARD20", "20% Board Exam Special Offer", "percent", 20, 300, 9, null, now]);
    await db.run(promoSql, ["SCHOLAR100", "100% Merit Scholarship Pass (Free Unlock)", "percent", 100, 50, 2, null, now]);
  }

  // 5. Development Sample Students & Enrollments
  const studentCountRow = await db.get("SELECT COUNT(*) AS cnt FROM users WHERE role = 'student'");
  let aaravId = null;

  if (!env.isProd && Number(studentCountRow?.cnt || 0) === 0) {
    const studentHash = bcrypt.hashSync("Student@123", 10);
    const insertStudentSql = `INSERT INTO users (full_name, email, phone, password_hash, role, target_class, heard_from, referral_code_used, onboarding_completed, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'student', ?, ?, ?, 1, 1, ?, ?)
       RETURNING id`;

    const aaravRes = await db.get(insertStudentSql, [
      "Aarav Sharma",
      "aarav@studynotes.space",
      "9811223344",
      studentHash,
      "10th",
      "Instagram",
      "WELCOME10",
      now,
      now,
    ]);
    aaravId = aaravRes.id;

    const diyaRes = await db.get(insertStudentSql, [
      "Diya Verma",
      "diya@studynotes.space",
      "9822334455",
      studentHash,
      "12th",
      "YouTube",
      "BOARD20",
      now,
      now,
    ]);
    const diyaId = diyaRes.id;

    const rohanRes = await db.get(insertStudentSql, [
      "Rohan Gupta",
      "rohan@studynotes.space",
      "9833445566",
      studentHash,
      "10th",
      "Google",
      null,
      now,
      now,
    ]);
    const rohanId = rohanRes.id;

    await db.run(insertStudentSql, [
      "Meera Nair",
      "meera@studynotes.space",
      "9844556677",
      studentHash,
      "8th",
      "Friend/Teacher",
      null,
      now,
      now,
    ]);

    const insertOrderSql = `INSERT INTO orders (user_id, class_name, base_amount_inr, discount_amount_inr, final_amount_inr, promo_code, gateway, razorpay_order_id, razorpay_payment_id, status, paid_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'razorpay', ?, ?, 'paid', ?, ?)
       RETURNING id`;
    const insertEnrollmentSql = `INSERT INTO enrollments (user_id, class_name, order_id, purchased_at, expires_at, is_revoked, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`;

    const aaravPurchased = new Date(Date.now() - 12 * 86400000);
    const aaravExpires = new Date(aaravPurchased.getTime() + 365 * 86400000);
    const o1 = await db.get(insertOrderSql, [
      aaravId,
      "10th",
      49,
      10,
      39,
      "WELCOME10",
      "order_seed_aarav_10",
      "pay_seed_aarav_10",
      aaravPurchased.toISOString(),
      aaravPurchased.toISOString(),
    ]);
    await db.run(insertEnrollmentSql, [
      aaravId,
      "10th",
      o1.id,
      aaravPurchased.toISOString(),
      aaravExpires.toISOString(),
      aaravPurchased.toISOString(),
    ]);

    const diyaPurchased = new Date(Date.now() - 3 * 86400000);
    const diyaExpires = new Date(diyaPurchased.getTime() + 365 * 86400000);
    const o2 = await db.get(insertOrderSql, [
      diyaId,
      "12th",
      49,
      10,
      39,
      "BOARD20",
      "order_seed_diya_12",
      "pay_seed_diya_12",
      diyaPurchased.toISOString(),
      diyaPurchased.toISOString(),
    ]);
    await db.run(insertEnrollmentSql, [
      diyaId,
      "12th",
      o2.id,
      diyaPurchased.toISOString(),
      diyaExpires.toISOString(),
      diyaPurchased.toISOString(),
    ]);

    const rohanPurchased = new Date(Date.now() - 370 * 86400000);
    const rohanExpires = new Date(rohanPurchased.getTime() + 365 * 86400000);
    const o3 = await db.get(insertOrderSql, [
      rohanId,
      "10th",
      49,
      0,
      49,
      null,
      "order_seed_rohan_10",
      "pay_seed_rohan_10",
      rohanPurchased.toISOString(),
      rohanPurchased.toISOString(),
    ]);
    await db.run(insertEnrollmentSql, [
      rohanId,
      "10th",
      o3.id,
      rohanPurchased.toISOString(),
      rohanExpires.toISOString(),
      rohanPurchased.toISOString(),
    ]);
  }

  if (env.isProd) {
    const legacyDemoStudents = await db.all(
      `SELECT id, password_hash FROM users
       WHERE role = 'student'
         AND email IN (
           'aarav@studynotes.space',
           'diya@studynotes.space',
           'rohan@studynotes.space',
           'meera@studynotes.space'
         )`
    );
    for (const student of legacyDemoStudents) {
      if (bcrypt.compareSync("Student@123", student.password_hash)) {
        await db.run("UPDATE users SET is_active = 0, updated_at = ? WHERE id = ?", [
          now,
          student.id,
        ]);
      }
    }
  }

  // 6. Seed Notes + Real Generated PDFs (persisted into PostgreSQL BYTEA / SQLite BLOB)
  const noteCountRow = await db.get("SELECT COUNT(*) AS cnt FROM notes");
  if (Number(noteCountRow?.cnt || 0) === 0) {
    const adminRow = await db.get("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
    const insertNoteSql = `INSERT INTO notes (class_name, subject, chapter_number, chapter_title, content_type, title, description, file_name, original_filename, file_size_bytes, page_count, is_published, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
       RETURNING id`;

    for (let i = 0; i < SEED_NOTES_BLUEPRINTS.length; i++) {
      const bp = SEED_NOTES_BLUEPRINTS[i];
      const slug = `${bp.class_name}-${bp.subject.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-ch${bp.chapter_number}-${bp.content_type}-${i + 1}.pdf`;
      const pdfMeta = await generateSampleStudyPdf({
        fileName: slug,
        className: bp.class_name,
        subject: bp.subject,
        chapterNumber: bp.chapter_number,
        chapterTitle: bp.chapter_title,
        contentType: bp.content_type,
        title: bp.title,
        sections: bp.sections,
      });

      const insertedNote = await db.get(insertNoteSql, [
        bp.class_name,
        bp.subject,
        bp.chapter_number,
        bp.chapter_title,
        bp.content_type,
        bp.title,
        bp.description,
        pdfMeta.fileName,
        `${bp.title.replace(/[^a-zA-Z0-9]+/g, "_")}.pdf`,
        pdfMeta.fileSizeBytes,
        pdfMeta.pageCount,
        adminRow?.id || null,
        now,
        now,
      ]);

      // Persist PDF bytes into permanent DB BYTEA/BLOB storage
      const fs = await import("node:fs");
      const path = await import("node:path");
      const fileBuf = fs.default.readFileSync(path.default.join(env.paths.pdfDir, pdfMeta.fileName));
      await savePermanentPdf({
        noteId: insertedNote.id,
        fileName: pdfMeta.fileName,
        buffer: fileBuf,
      });
    }
  }

  // 7. Seed MCQ Tests & Questions (only if tests empty)
  const testCountRow = await db.get("SELECT COUNT(*) AS cnt FROM tests");
  let firstTestId = null;
  if (Number(testCountRow?.cnt || 0) === 0) {
    const adminRow = await db.get("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
    await withTransaction(async (tx) => {
      const insertTestSql = `INSERT INTO tests (class_name, subject, title, description, duration_minutes, allow_untimed_mode, marks_per_question, negative_marks, is_published, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
         RETURNING id`;
      const insertQSql = `INSERT INTO test_questions (test_id, question_order, question_text, option_a, option_b, option_c, option_d, correct_option, explanation)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;

      for (const t of SEED_TESTS) {
        const res = await tx.get(insertTestSql, [
          t.class_name,
          t.subject,
          t.title,
          t.description,
          t.duration_minutes,
          t.allow_untimed_mode,
          t.marks_per_question,
          t.negative_marks,
          adminRow?.id || null,
          now,
          now,
        ]);
        const tid = res.id;
        if (!firstTestId) firstTestId = tid;

        for (let idx = 0; idx < t.questions.length; idx++) {
          const q = t.questions[idx];
          await tx.run(insertQSql, [
            tid,
            idx + 1,
            q.question_text,
            q.option_a,
            q.option_b,
            q.option_c,
            q.option_d,
            q.correct_option,
            q.explanation,
          ]);
        }
      }
    });
  }

  // 8. Lightweight Score Summary Records
  const totalAttemptRow = await db.get("SELECT COUNT(*) AS cnt FROM test_attempts");
  if (Number(totalAttemptRow?.cnt || 0) === 0) {
    const insertSummarySql = `INSERT INTO test_attempts (
        test_id, user_id, student_name, class_name, subject, chapter_topic, test_title,
        source_type, mode, total_questions, correct_count, wrong_count, unanswered_count,
        score, max_score, percentage, time_taken_seconds, submitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'timed', ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    const aaravRow = await db.get("SELECT id, full_name FROM users WHERE email = 'aarav@studynotes.space'");
    const rohanRow = await db.get("SELECT id, full_name FROM users WHERE email = 'rohan@studynotes.space'");
    const diyaRow = await db.get("SELECT id, full_name FROM users WHERE email = 'diya@studynotes.space'");

    if (aaravRow) {
      await db.run(insertSummarySql, [
        firstTestId,
        aaravRow.id,
        aaravRow.full_name,
        "10th",
        "Mathematics",
        "Real Numbers & Quadratics",
        "Mathematics — Real Numbers & Quadratics",
        "auto",
        10,
        8,
        2,
        0,
        8,
        10,
        80,
        345,
        new Date(Date.now() - 2 * 86400000).toISOString(),
      ]);
      await db.run(insertSummarySql, [
        null,
        aaravRow.id,
        aaravRow.full_name,
        "10th",
        "Science",
        "Chemical Reactions & Equations",
        "Science — Chemical Reactions & Equations",
        "auto",
        10,
        9,
        1,
        0,
        9,
        10,
        90,
        280,
        new Date(Date.now() - 1 * 86400000).toISOString(),
      ]);
    }

    if (rohanRow) {
      await db.run(insertSummarySql, [
        null,
        rohanRow.id,
        rohanRow.full_name,
        "10th",
        "Mathematics",
        "Quadratic Equations",
        "Mathematics — Quadratic Equations",
        "auto",
        10,
        7,
        3,
        0,
        7,
        10,
        70,
        410,
        new Date(Date.now() - 8 * 86400000).toISOString(),
      ]);
    }

    if (diyaRow) {
      await db.run(insertSummarySql, [
        null,
        diyaRow.id,
        diyaRow.full_name,
        "12th",
        "Physics",
        "Electric Charges and Fields",
        "Physics — Electric Charges and Fields",
        "auto",
        10,
        9,
        1,
        0,
        9,
        10,
        90,
        310,
        new Date(Date.now() - 2 * 86400000).toISOString(),
      ]);
    }
  }

  // 9. Ensure 1 Free Sample chapter per major subject & backfill disk PDFs into permanent DB storage
  const freeSampleRow = await db.get("SELECT COUNT(*) AS cnt FROM notes WHERE is_free_sample = 1");
  if (Number(freeSampleRow?.cnt || 0) === 0) {
    await db.run(
      `UPDATE notes
       SET is_free_sample = 1
       WHERE id IN (
         SELECT MIN(id)
         FROM notes
         WHERE content_type = 'chapter_notes'
         GROUP BY class_name, subject
       )`
    );
  }
  await backfillDiskPdfsToDatabase();
}

// Allow running `node src/db/seed.js` directly
const isDirectRun = process.argv[1] && process.argv[1].endsWith("seed.js");
if (isDirectRun) {
  runSeed()
    .then(() => {
      console.log("StudyNotes database seeded successfully.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Failed to seed database:", err);
      process.exit(1);
    });
}
