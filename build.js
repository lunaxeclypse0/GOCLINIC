// Builds the upload-ready site into dist/.
//  - Your own JS is obfuscated (scrambled), CSS and HTML are minified.
//  - Source files in this folder stay clean and readable. Edit those, never dist/.
// Run: npm run build   (Netlify runs this automatically on every push)
const fs = require('fs');
const path = require('path');
const JavaScriptObfuscator = require('javascript-obfuscator');
const CleanCSS = require('clean-css');
const { minify: minifyHtml } = require('html-minifier-terser');

const SRC = __dirname;
const OUT = path.join(SRC, 'dist');

// Never copied to the live site
const SKIP = new Set([
  'dist', 'node_modules', '.git', '.vscode', '.claude', '.gitignore',
  'build.js', 'package.json', 'package-lock.json', 'netlify.toml', 'readme.md',
  'asd.pdf', 'js', '_old_style.css', '_cssdiff.html',
]);
// Already minified third-party files: copy as-is
const VENDOR = /\.min\.js$/;

const obfuscate = (code) => JavaScriptObfuscator.obfuscate(code, {
  compact: true,
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 0.75,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,      // keep onclick="openModal()" etc. working
  controlFlowFlattening: false,
  deadCodeInjection: false,
  selfDefending: false,
}).getObfuscatedCode();

const css = new CleanCSS({ level: 1 }); // level 1 = safe, never reorders rules

const htmlOptions = {
  collapseWhitespace: true,
  conservativeCollapse: true, // keeps one space between inline elements, so layout stays the same
  removeComments: true,
  minifyCSS: { level: 1 },
  // <script> blocks inside the HTML get scrambled too; onclick="..." attributes are left as-is
  minifyJS: (code, inline) => (inline || !code.trim() ? code : obfuscate(code)),
};

async function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  const stats = { js: 0, css: 0, html: 0, copied: 0 };

  const walk = async (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = path.relative(SRC, path.join(dir, entry.name));
      if (SKIP.has(rel.split(path.sep)[0])) continue;
      const from = path.join(SRC, rel);
      const to = path.join(OUT, rel);
      if (entry.isDirectory()) { await walk(from); continue; }
      fs.mkdirSync(path.dirname(to), { recursive: true });
      const ext = path.extname(entry.name).toLowerCase();

      if (ext === '.js' && !VENDOR.test(entry.name)) {
        fs.writeFileSync(to, obfuscate(fs.readFileSync(from, 'utf8'))); stats.js++;
      } else if (ext === '.css') {
        const res = css.minify(fs.readFileSync(from, 'utf8'));
        if (res.errors.length) throw new Error(rel + ': ' + res.errors.join(', '));
        fs.writeFileSync(to, res.styles); stats.css++;
      } else if (ext === '.html') {
        fs.writeFileSync(to, await minifyHtml(fs.readFileSync(from, 'utf8'), htmlOptions)); stats.html++;
      } else {
        fs.copyFileSync(from, to); stats.copied++;
      }
    }
  };

  await walk(SRC);
  console.log(`dist/ ready: ${stats.html} HTML, ${stats.css} CSS, ${stats.js} JS scrambled, ${stats.copied} other files copied`);
}

build().catch((e) => { console.error(e); process.exit(1); });
