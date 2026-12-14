import fs from "node:fs";
import path from "node:path";

const roots = ["frontend", "backend"];
const exts = new Set([".js", ".jsx", ".html", ".css", ".json", ".md"]);
const pairs = [
  ["â€¢", "•"],
  ["â€”", "—"],
  ["â€“", "-"],
  ["â€™", "'"],
  ["â€œ", '"'],
  ["â€", '"'],
  ["â‚¹", "₹"],
  ["â‚™", "n"],
  ["â‚‚", "2"],
  ["â‚ƒ", "3"],
  ["â‚„", "4"],
  ["â‚", "1"],
  ["â‚€", "0"],
  ["â¶", "6"],
  ["â»", "-"],
  ["âˆ’", "-"],
  ["âˆš", "sqrt"],
  ["â‰ ", "!="],
  ["â‰", "!="],
  ["â†’", "->"],
  ["Ã—", "x"],
  ["Â²", "^2"],
  ["Â³", "^3"],
  ["Â¹", "^1"],
  ["Â°", " deg"],
  ["Â½", "1/2"],
  ["Â·", "."],
  ["Ï€", "pi"],
  ["Î¸", "theta"],
  ["Î±", "alpha"],
  ["Î²", "beta"],
  ["Î¦", "Phi"],
  ["Ï„", "tau"],
  ["Î©", "ohm"],
  ["iÌ‚", "i"],
  ["jÌ‚", "j"],
  ["kÌ‚", "k"],
  ["Â", ""],
];

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const name of fs.readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === ".git") continue;
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, acc);
    else if (exts.has(path.extname(name))) acc.push(p);
  }
  return acc;
}

const changed = [];
for (const root of roots) {
  for (const file of walk(root)) {
    let s = fs.readFileSync(file, "utf8");
    const orig = s;
    for (const [from, to] of pairs) s = s.split(from).join(to);
    if (s !== orig) {
      fs.writeFileSync(file, s, "utf8");
      changed.push(file);
    }
  }
}
console.log(changed.length ? changed.join("\n") : "no files");
