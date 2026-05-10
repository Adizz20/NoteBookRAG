const fs = require('fs');
const path = require('path');

const sourceFile = 'c:/Users/mamta/Downloads/NotebookLM.jsx';
const targetJs = 'src/App.jsx';
const targetCss = 'src/App.css';

try {
    let content = fs.readFileSync(sourceFile, 'utf8');

    // Extract CSS
    const stylesStart = content.indexOf('const styles = `');
    const stylesEnd = content.indexOf('`;', stylesStart);
    
    if (stylesStart === -1 || stylesEnd === -1) {
        throw new Error('Could not find styles block in source file');
    }

    const cssContent = content.slice(stylesStart + 16, stylesEnd).trim();
    fs.writeFileSync(targetCss, cssContent);

    // Prepare JS
    let jsContent = content.slice(0, stylesStart) + content.slice(stylesEnd + 2);
    
    // Add import './App.css'
    if (!jsContent.includes("import './App.css'")) {
        jsContent = jsContent.replace('import uploadIcon from "./assets/upload-file.png";', 'import uploadIcon from "./assets/upload-file.png";\nimport \'./App.css\';');
    }
    
    // Remove the <style>{styles}</style> tag if it exists
    jsContent = jsContent.replace('<style>{styles}</style>', '');

    fs.writeFileSync(targetJs, jsContent);
    console.log('Successfully updated App.jsx and App.css from NotebookLM.jsx');
} catch (err) {
    console.error('Error:', err.message);
}
