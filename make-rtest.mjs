import fs from "node:fs/promises";
import path from "node:path";
const root = process.cwd();
let html = await fs.readFile(path.join(root, "dist/index.html"), "utf8");
const script = `
<script>
function fire(el, type, x, y, buttons) {
  el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons: buttons }));
}
setTimeout(function () {
  var sv = document.getElementById("svCanvas");
  var r = sv.getBoundingClientRect();
  fire(sv, "pointerdown", r.left + r.width * 0.2, r.top + r.height * 0.8, 1);
  for (var i = 1; i <= 10; i++) {
    fire(sv, "pointermove", r.left + r.width * (0.2 + i * 0.06), r.top + r.height * (0.8 - i * 0.06), 1);
  }
  fire(sv, "pointerup", r.left + r.width * 0.8, r.top + r.height * 0.2, 0);
  document.title = "done";
}, 1200);
</script>
`;
html = html.replace("</body>", script + "</body>");
await fs.writeFile(path.join(root, "dist/rtest.html"), html, "utf8");
console.log("ok");
