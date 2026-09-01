import fs from 'node:fs';
fs.copyFileSync('index.html', 'index.classic.html');
let h = fs.readFileSync('index.html', 'utf8');
const errEnd = h.indexOf('</script>', h.indexOf('errtrap'));
const head = h.slice(0, errEnd + '</script>'.length);
fs.writeFileSync('index.html', head + '\n<!-- 依赖顺序由 ES Module import 决定（Vite 打包） -->\n<script type="module" src="/src/main.ts"></script>\n</body>\n</html>\n');
const out = fs.readFileSync('index.html', 'utf8');
console.log('tail:', JSON.stringify(out.slice(-220)));
