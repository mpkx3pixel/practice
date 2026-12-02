# Focused Task Report

## Summary
Added code block rendering support to the practice/test/outline system and created exercise 010 from B8.pdf.

## Changes Made

### 1. Code rendering feature (3 files modified)
- **`practice.js`**: Extended `appendQuestionImage()` to render collapsible `<details>` code block when `item.code` exists
- **`outline.js`**: Added `appendQuestionImage()` helper (same pattern)  
- **`test.js`**: Added `appendQuestionImage()` helper

### 2. New exercise 010 (from B8.pdf)
- **`exercises/010/section-1.json`**: 20 MCQ (D1) - HTML fundamentals, image/audio/video tags, attributes
- **`exercises/010/section-2.json`**: 10 True/False (D2) - HTML attributes, tags, code semantics
- **`exercises/index.json`**: Updated to 10 exercises total

### 3. CSS styling
- Added `.code-details`, `.code-summary`, `.code-block` for collapsible code display with proper indentation and line wrapping

## Usage
Add `code` and optional `codeLang` fields to question JSON items:
```json
{ "q": "...", "code": "<div>hello</div>", "codeLang": "html" }
```
Renders as collapsible block below the question.

## Verification
- All JSON files valid
- 3 renderer files have the helper function
- Exercise 010 properly integrated into index
