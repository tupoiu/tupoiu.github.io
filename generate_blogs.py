import html
import os

# Get all markdown files in the blogs folder,
# ignoring those which start with underscore.
blog_paths = [path for path in os.listdir("blogs")
              if path.endswith(".md")
              and not path.startswith("_")]

# Start with the latest blog
blog_paths = list(reversed(sorted(blog_paths)))

blogs = []
for blog_path in blog_paths:
    with open(f"blogs/{blog_path}", "r", encoding="utf-8") as markdown_file:
        markdown = markdown_file.read()

    escaped = html.escape(markdown)
    blogs.append(
        f'<article class="blog-markdown" id="{blog_path}">'
        f'<textarea hidden>{escaped}</textarea>'
        f'</article>'
    )

template = open("blog_template.html", "r", encoding="utf-8").read()

# Create the contents page at the top of the
# blog which links to each blog on the page
blog_contents = map(lambda name: f"<a href='#{name}'>- {name}</a>", blog_paths)

blog_html = template.replace("###BLOGS###", "\n<hr>\n".join(blogs))
blog_html = blog_html.replace("###BLOG-CONTENTS###", "<br>".join(blog_contents))

with open("blogs.html", "w", encoding="utf-8") as output:
    output.write(blog_html)
