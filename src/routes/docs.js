const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const { gfmHeadingId } = require('marked-gfm-heading-id');
const { execFileSync } = require('child_process');
const helmet = require('helmet');

// Configure marked with GitHub Flavored Markdown heading IDs
marked.use(gfmHeadingId());

// Apply relaxed CSP specifically for the documentation hub to allow Mermaid.js
router.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'https:'],
      },
    },
  }),
);

const docsDir = path.join(__dirname, '../../docs');

// Helper to get all markdown files
const getDocFiles = () => {
  try {
    const files = fs.readdirSync(docsDir);
    return files.filter((f) => f.endsWith('.md') && f !== 'task.md');
  } catch (error) {
    console.error('Error reading docs directory:', error);
    return [];
  }
};

// Helper to sanitize filename to prevent path traversal
const sanitizeFilename = (filename) => {
  if (!filename || typeof filename !== 'string') return null;
  // Only allow alphanumeric characters, hyphens, underscores, dots, and spaces, ending with .md
  if (!/^[a-zA-Z0-9_\-. ]+\.md$/.test(filename)) return null;
  
  const resolved = path.resolve(docsDir, filename);
  // Ensure the resolved path remains inside the docsDir
  if (!resolved.startsWith(path.resolve(docsDir))) return null;
  return filename;
};

// Helper for Git operations
const commitAndPush = (filename) => {
  try {
    const fullPath = path.join(docsDir, filename);
    // Use execFileSync to avoid shell command injection
    execFileSync('git', ['add', '--', fullPath]);
    execFileSync('git', ['commit', '-m', `docs: user update of ${filename} via browser [skip ci]`]);
    execFileSync('git', ['push', 'origin']);
    return true;
  } catch (error) {
    console.error('Git operation failed:', error.message);
    return false;
  }
};

// Hub Index Route
router.get('/', (req, res) => {
  const files = getDocFiles();

  // Categorize
  const productDocs = files.filter((f) => {
    const lower = f.toLowerCase();
    return lower.includes('product') || lower.includes('glossary') || lower.includes('onboarding');
  });

  const devDocs = files.filter((f) => {
    const lower = f.toLowerCase();
    return (
      lower.includes('developer') ||
      lower.includes('architecture') ||
      lower.includes('api') ||
      lower.includes('infrastructure') ||
      lower.includes('chart') ||
      lower.includes('backend') ||
      lower.includes('concepts') ||
      lower.includes('technical')
    );
  });

  const backendWorkflows = files.filter((f) => f.startsWith('WP_') && f.endsWith('Workflow.md'));
  const frontendWorkflows = files.filter((f) => f.startsWith('FE_'));

  const categorized = new Set([
    ...productDocs,
    ...devDocs,
    ...backendWorkflows,
    ...frontendWorkflows,
  ]);
  const others = files.filter((f) => !categorized.has(f));

  const renderList = (list, title, emoji) => {
    if (list.length === 0) return '';
    return `
            <div class="category-card">
                <div class="category-header">
                    <span class="category-icon">${emoji}</span>
                    <h3>${title}</h3>
                </div>
                <ul class="doc-list">
                    ${list
                      .map(
                        (f) => `
                        <li>
                            <a href="/docs/guide/${encodeURIComponent(f)}" class="doc-link">
                                <span class="doc-name">${f.replace('.md', '').replace(/_/g, ' ')}</span>
                                <svg class="arrow-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                            </a>
                        </li>
                    `,
                      )
                      .join('')}
                </ul>
            </div>
        `;
  };

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Docs Hub | Workleisure</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
        <style>
            :root {
                --primary: #2563eb;
                --primary-hover: #1d4ed8;
                --bg: #f8fafc;
                --card-bg: rgba(255, 255, 255, 0.9);
                --text-main: #0f172a;
                --text-muted: #475569;
                --border: rgba(0, 0, 0, 0.1);
                --accent: #2563eb;
                --glass-bg: rgba(248, 250, 252, 0.8);
            }
            * { box-sizing: border-box; transition: all 0.2s ease; }
            body { 
                font-family: 'Inter', system-ui, sans-serif; 
                line-height: 1.6; 
                color: var(--text-main); 
                background: var(--bg);
                min-height: 100vh;
                margin: 0;
                padding: 0;
            }
            .container { max-width: 1200px; margin: 0 auto; padding: 3rem 2rem; }
            header { 
                display: flex; 
                justify-content: space-between; 
                align-items: center; 
                margin-bottom: 4rem;
                background: var(--glass-bg);
                backdrop-filter: blur(12px);
                padding: 1.5rem 2rem;
                border-radius: 16px;
                border: 1px solid var(--border);
                position: sticky;
                top: 1rem;
                z-index: 100;
            }
            .logo-group h1 { 
                margin: 0; 
                font-size: 1.5rem; 
                font-weight: 700;
                background: linear-gradient(to right, #1e40af, #2563eb);
                -webkit-background-clip: text;
                -webkit-text-fill-color: transparent;
            }
            .logo-group p { margin: 0; font-size: 0.875rem; color: var(--text-muted); }
            
            .nav-actions { display: flex; gap: 1rem; }
            .btn-api { 
                background: #85ea2d; 
                color: #000; 
                padding: 0.6rem 1.2rem; 
                border-radius: 8px; 
                font-weight: 600; 
                text-decoration: none;
                font-size: 0.875rem;
                display: flex;
                align-items: center;
                gap: 0.5rem;
            }
            .btn-api:hover { transform: translateY(-2px); box-shadow: 0 4px 12px rgba(133, 234, 45, 0.3); }

            .grid { 
                display: grid; 
                grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); 
                gap: 2rem; 
            }
            .category-card { 
                background: var(--card-bg); 
                box-shadow: 0 4px 20px rgba(0,0,0,0.2);
                border: 1px solid var(--border); 
                border-radius: 16px; 
                padding: 2rem; 
                backdrop-filter: blur(8px);
                display: flex;
                flex-direction: column;
            }
            .category-card:hover { border-color: var(--accent); transform: translateY(-4px); }
            
            .category-header { display: flex; align-items: center; gap: 1rem; margin-bottom: 1.5rem; }
            .category-icon { font-size: 1.5rem; padding: 0.5rem; background: rgba(37, 99, 235, 0.1); border-radius: 12px; }
            .category-header h3 { margin: 0; font-size: 1.25rem; font-weight: 600; color: #0f172a; }
            
            .doc-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.5rem; }
            .doc-link { 
                display: flex; 
                justify-content: space-between; 
                align-items: center; 
                padding: 0.75rem 1rem; 
                border-radius: 8px; 
                color: var(--text-muted); 
                text-decoration: none;
                background: rgba(0,0,0,0.03);
                font-size: 0.935rem;
            }
            .doc-link:hover { 
                background: rgba(0,0,0,0.06); 
                color: #0f172a; 
                padding-left: 1.25rem;
            }
            .arrow-icon { opacity: 0; transform: translateX(-10px); }
            .doc-link:hover .arrow-icon { opacity: 1; transform: translateX(0); color: var(--accent); }

            @media (max-width: 768px) {
                header { flex-direction: column; text-align: center; gap: 1.5rem; }
                .grid { grid-template-columns: 1fr; }
            }
        </style>
    </head>
    <body>
        <div class="container">
            <header>
                <div class="logo-group">
                    <h1>Workleisure Documentation</h1>
                    <p>Internal Engineering & Product Resources</p>
                </div>
                <div class="nav-actions">
                    <a href="/api-docs" class="btn-api">
                        <span>Rest API Specs</span>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3"/></svg>
                    </a>
                </div>
            </header>
            <div class="grid">
                ${renderList(productDocs, 'Product & Onboarding', '🚀')}
                ${renderList(devDocs, 'Developer & Technical', '🛠️')}
                ${renderList(backendWorkflows, 'Backend Workflows', '⛓️')}
                ${renderList(frontendWorkflows, 'Frontend Architecture', '🎨')}
                ${renderList(others, 'Resources', '📚')}
            </div>
        </div>
    </body>
    </html>
    `;
  res.send(html);
});

// Guide Render Route
router.get('/guide/:filename', (req, res) => {
  const filename = sanitizeFilename(req.params.filename);
  if (!filename) return res.status(400).send('Invalid filename');

  const filePath = path.join(docsDir, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).send('Document not found');
  }

  try {
    const mdContent = fs.readFileSync(filePath, 'utf8');
    const parsedContent = marked.parse(mdContent);
    const title = filename.replace('.md', '').replace(/_/g, ' ');

    const html = `
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>${title} | Workleisure Docs</title>
            <link rel="preconnect" href="https://fonts.googleapis.com">
            <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
            <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
            <script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script>
            <style>
                :root {
                    --bg: #f8fafc;
                    --text: #0f172a;
                    --primary: #2563eb;
                    --border: rgba(0,0,0,0.1);
                    --glass: rgba(248, 250, 252, 0.9);
                    --code-bg: #f1f5f9;
                }
                body { 
                    font-family: 'Inter', sans-serif; 
                    background: var(--bg);
                    color: var(--text);
                    line-height: 1.7;
                    margin: 0;
                    padding: 0;
                }
                nav { 
                    position: sticky;
                    top: 0;
                    background: var(--glass);
                    backdrop-filter: blur(8px);
                    border-bottom: 1px solid var(--border);
                    display: flex; 
                    justify-content: space-between; 
                    align-items: center; 
                    padding: 1rem 4rem;
                    z-index: 100;
                }
                .nav-left a { color: var(--text); text-decoration: none; font-weight: 500; display: flex; align-items: center; gap: 0.5rem; }
                .nav-left a:hover { color: var(--primary); }
                
                .btn-edit { 
                    background: var(--primary); 
                    color: #fff; 
                    padding: 0.5rem 1rem; 
                    border-radius: 6px; 
                    text-decoration: none; 
                    font-size: 0.875rem;
                    font-weight: 600;
                }
                .btn-edit:hover { opacity: 0.9; transform: translateY(-1px); }

                main { max-width: 900px; margin: 4rem auto; padding: 0 2rem; }
                
                /* Markdown Styling */
                h1 { font-size: 2.5rem; margin-bottom: 2rem; color: #0f172a; }
                h2 { font-size: 1.75rem; margin-top: 3rem; border-bottom: 1px solid var(--border); padding-bottom: 0.5rem; color: var(--primary); }
                h3 { font-size: 1.25rem; margin-top: 2rem; color: #1e293b; }
                p { margin-bottom: 1.5rem; color: #334155; }
                
                pre { 
                    background: var(--code-bg); 
                    padding: 1.5rem; 
                    border-radius: 12px; 
                    border: 1px solid var(--border); 
                    overflow-x: auto;
                    margin: 2rem 0;
                }
                /* Mermaid Diagram Styling */
                .mermaid {
                    background: #ffffff;
                    padding: 2.5rem;
                    border-radius: 16px;
                    margin: 3rem 0;
                    display: flex;
                    justify-content: center;
                    border: 1px solid var(--border);
                    box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
                    overflow-x: auto;
                }
                .mermaid svg {
                    max-width: 100% !important;
                    height: auto !important;
                }

                code { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.9em; }
                :not(pre) > code { 
                    background: rgba(37, 99, 235, 0.1); 
                    color: var(--primary); 
                    padding: 0.2rem 0.4rem; 
                    border-radius: 4px; 
                }
                
                table { border-collapse: collapse; width: 100%; margin: 2rem 0; background: #ffffff; border-radius: 8px; overflow: hidden; }
                th, td { border: 1px solid var(--border); padding: 12px 16px; text-align: left; }
                th { background: #f1f5f9; color: #0f172a; font-weight: 600; }
                
                blockquote { 
                    border-left: 4px solid var(--primary);
                    margin: 2rem 0;
                    padding: 1rem 2rem;
                    background: rgba(37, 99, 235, 0.05);
                    border-radius: 0 8px 8px 0;
                }

                @media (max-width: 768px) {
                    nav { padding: 1rem 2rem; }
                    main { margin: 2rem auto; }
                    h1 { font-size: 2rem; }
                    .mermaid { padding: 1rem; }
                }
            </style>
        </head>
        <body>
            <nav>
                <div class="nav-left">
                    <a href="/docs">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 18-6-6 6-6"/></svg>
                        Hub
                    </a>
                </div>
                <a href="/docs/edit/${encodeURIComponent(filename)}" class="btn-edit">✏️ Edit Documentation</a>
            </nav>
            <main>
                <article id="content">${parsedContent}</article>
            </main>
            <script type="module">
                import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs';

                // Initialize Mermaid with Dark Theme
                mermaid.initialize({ 
                    startOnLoad: false,
                    theme: 'default',
                    securityLevel: 'loose',
                    fontFamily: 'Inter',
                });

                // Comprehensive detection of mermaid blocks
                const content = document.querySelector('#content');
                const codeBlocks = content.querySelectorAll('pre code');
                let hasMermaid = false;

                codeBlocks.forEach(function(codeNode) {
                    const text = codeNode.textContent.trim();
                    const isMermaid = codeNode.classList.contains('language-mermaid') || 
                                     codeNode.classList.contains('lang-mermaid') ||
                                     text.startsWith('sequenceDiagram') ||
                                     text.startsWith('graph ') ||
                                     text.startsWith('flowchart ') ||
                                     text.startsWith('gantt') ||
                                     text.startsWith('classDiagram');

                    if (isMermaid) {
                        hasMermaid = true;
                        const preNode = codeNode.parentNode;
                        const mermaidDiv = document.createElement('div');
                        mermaidDiv.className = 'mermaid';
                        mermaidDiv.textContent = text;
                        preNode.parentNode.replaceChild(mermaidDiv, preNode);
                    }
                });

                if (hasMermaid) {
                    await mermaid.run();
                }
            </script>
        </body>
        </html>
        `;
    res.send(html);
  } catch (e) {
    res.status(500).send('Render error');
  }
});

// Edit Interface
router.get('/edit/:filename', (req, res) => {
  const filename = sanitizeFilename(req.params.filename);
  if (!filename) return res.status(400).send('Invalid filename');

  const filePath = path.join(docsDir, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).send('File not found');
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
        <title>Editing ${filename} | Workleisure</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
        <style>
            :root {
                --bg: #f8fafc;
                --card: #ffffff;
                --text: #0f172a;
                --primary: #2563eb;
                --border: rgba(0,0,0,0.1);
            }
            body { 
                font-family: 'Inter', sans-serif; 
                background: var(--bg);
                color: var(--text);
                margin: 0;
                padding: 2rem;
            }
            .editor-container { max-width: 1200px; margin: 0 auto; background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 2rem; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); }
            h1 { font-size: 1.5rem; margin: 0 0 1.5rem 0; color: #0f172a; }
            
            textarea { 
                width: 100%; 
                height: 65vh; 
                margin: 1rem 0; 
                padding: 1.5rem; 
                font-family: 'JetBrains Mono', 'Fira Code', monospace; 
                background: #f1f5f9;
                color: #1e293b;
                border: 1px solid var(--border); 
                border-radius: 8px; 
                font-size: 0.95rem; 
                line-height: 1.6;
                resize: vertical;
                outline: none;
            }
            textarea:focus { border-color: var(--primary); box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.2); }
            
            .toolbar { display: flex; justify-content: space-between; align-items: center; margin-top: 1rem; }
            .btn-save { background: var(--primary); color: #ffffff; border: none; padding: 0.75rem 2rem; border-radius: 6px; cursor: pointer; font-weight: 700; font-size: 1rem; }
            .btn-save:hover { opacity: 0.9; transform: translateY(-1px); }
            .btn-save:disabled { background: #94a3b8; cursor: not-allowed; transform: none; }
            
            .cancel-link { color: #475569; text-decoration: none; font-weight: 500; }
            .cancel-link:hover { color: #0f172a; }
        </style>
    </head>
    <body>
        <div class="editor-container">
            <h1>✏️ Editing: ${filename}</h1>
            <form action="/docs/save/${encodeURIComponent(filename)}" method="POST">
                <textarea name="content" spellcheck="false">${content}</textarea>
                <div class="toolbar">
                    <a href="/docs/guide/${encodeURIComponent(filename)}" class="cancel-link">Cancel</a>
                    <button type="submit" id="saveBtn" class="btn-save">Save & Sync to GitHub</button>
                </div>
            </form>
        </div>
        <script>
            document.querySelector('form').onsubmit = () => {
                const btn = document.querySelector('#saveBtn');
                btn.disabled = true;
                btn.innerText = 'Syncing with Git...';
            };
        </script>
    </body>
    </html>
    `;
  res.send(html);
});

// Save Handler
router.use(express.urlencoded({ extended: true, limit: '10mb' }));
router.post('/save/:filename', (req, res) => {
  const filename = sanitizeFilename(req.params.filename);
  if (!filename) return res.status(400).send('Invalid filename');
  const { content } = req.body;
  const filePath = path.join(docsDir, filename);

  if (!fs.existsSync(filePath)) return res.status(404).send('File not found');

  try {
    fs.writeFileSync(filePath, content);

    // Attempt Git operations
    const gitSuccess = commitAndPush(filename);

    const message = gitSuccess
      ? 'Saved and synced to GitHub successfully!'
      : 'Saved locally, but Git sync failed (check server logs).';

    res.send(`
            <script>
                alert("${message}");
                window.location.href = "/docs/guide/${encodeURIComponent(filename)}";
            </script>
        `);
  } catch (e) {
    console.error('Save failed:', e.message);
    res.status(500).send('Save failed. Please try again.');
  }
});

module.exports = router;
