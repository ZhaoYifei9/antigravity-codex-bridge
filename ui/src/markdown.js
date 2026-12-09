// Parse only escaped source. Generated markup is never fed back into the parser.
export function renderMarkdown(text) {
  const lines = String(text ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;")
    .split(/\r\n?|\n/);

  const inline = (source) => source.replace(
    /`([^`]+)`|\[([^\[\]\n]+)\]\(([^\s\\)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g,
    (token, code, label, href, bold, italic) => {
      if (code != null) return `<code>${code}</code>`;
      if (href != null) {
        return /^https?:\/\/[^/?#]/i.test(href)
          ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`
          : token;
      }
      return bold != null ? `<strong>${bold}</strong>` : `<em>${italic}</em>`;
    },
  );

  const fence = /^\s*```[\w+-]*\s*$/;
  const heading = /^(#{1,4})\s+(.+)$/;
  const quote = /^&gt; ?/;
  const list = /^(\s*)([-*]|\d+\.)\s+(.+)$/;
  const blockStart = (line) => fence.test(line) || heading.test(line) || quote.test(line) || list.test(line);
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i++];
    if (!line.trim()) continue;
    const title = heading.exec(line);
    if (fence.test(line)) {
      const code = [];
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i++]);
      if (i < lines.length) i++;
      blocks.push(`<pre class="md-code"><code>${code.join("\n")}</code></pre>`);
    } else if (title) {
      const level = title[1].length;
      blocks.push(`<h${level}>${inline(title[2])}</h${level}>`);
    } else if (quote.test(line)) {
      const quoted = [line.replace(quote, "")];
      while (i < lines.length && quote.test(lines[i])) quoted.push(lines[i++].replace(quote, ""));
      blocks.push(`<blockquote>${quoted.map(inline).join("<br>")}</blockquote>`);
    } else if (list.test(line)) {
      const html = [];
      const stack = [];
      let item = list.exec(line);
      const close = () => html.push(`</li></${stack.pop().tag}>`);
      while (item) {
        const indent = item[1].replace(/\t/g, "    ").length;
        const tag = item[2].endsWith(".") ? "ol" : "ul";
        while (stack.length && stack.at(-1).indent > indent) close();
        if (stack.at(-1)?.indent === indent && stack.at(-1).tag !== tag) close();
        if (!stack.length || stack.at(-1).indent < indent) {
          const start = tag === "ol" && item[2] !== "1." ? ` start="${item[2].slice(0, -1)}"` : "";
          html.push(`<${tag}${start}><li>`);
          stack.push({ tag, indent });
        } else {
          html.push("</li><li>");
        }
        html.push(inline(item[3]));
        item = i < lines.length ? list.exec(lines[i]) : null;
        if (item) i++;
      }
      while (stack.length) close();
      blocks.push(html.join(""));
    } else {
      const paragraph = [line];
      while (i < lines.length && lines[i].trim() && !blockStart(lines[i])) paragraph.push(lines[i++]);
      blocks.push(`<p>${paragraph.map(inline).join("<br>")}</p>`);
    }
  }
  return blocks.join("\n");
}
