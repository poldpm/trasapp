/* Genera una sola pàgina HTML (CSS i JS a dins) per publicar-la com a Artifact.
   Ús: node construeix-artifact.js <sortida.html> */
const fs = require('fs'), path = require('path');
const dir = __dirname;
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const head = html.match(/<head>([\s\S]*?)<\/head>/)[1];
const body = html.match(/<body>([\s\S]*?)<\/body>/)[1];
const keep = head.split('\n').filter(l => /<title>|claude:viewport|name="description"|theme-color|fonts\.g/.test(l)).join('\n');
/* la tipografia Escolar va dins de la pàgina (una pàgina sola no pot carregar fitxers del costat) */
const css = fs.readFileSync(path.join(dir, 'css/app.css'), 'utf8')
  .replace(/url\('\.\.\/fonts\/escolar\.woff2'\) format\('woff2'\), url\('\.\.\/fonts\/escolar\.ttf'\) format\('truetype'\)/,
    "url('data:font/woff2;base64," + fs.readFileSync(path.join(dir, 'fonts/escolar.woff2')).toString('base64') + "') format('woff2')")
  .replace(/url\('\.\.\/fonts\/escolar-puntets\.woff2'\) format\('woff2'\), url\('\.\.\/fonts\/escolar-puntets\.ttf'\) format\('truetype'\)/,
    "url('data:font/woff2;base64," + fs.readFileSync(path.join(dir, 'fonts/escolar-puntets.woff2')).toString('base64') + "') format('woff2')");
const cos = body
  .replace(/<script src="([^"]+)"><\/script>/g, (_, src) => '<script>\n' + fs.readFileSync(path.join(dir, src), 'utf8') + '\n</script>');
const out = `${keep}\n<style>\n${css}\n</style>\n<script>document.documentElement.lang='ca';</script>\n${cos}`;
fs.writeFileSync(process.argv[2], out);
console.log('ok', out.length);
