import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseResumeText, importIsEmpty, IMPORT_LIMITS } from '../src/lib/resume-import.js';

const builderExport = `Shobhit Gupta
Your headline
you@example.com | Your phone number | City, Country | your-website.example · linkedin.com/in/your-name

SUMMARY
Add a short summary of your experience, strengths, and goals.

EXPERIENCE
Frontend Engineer - Northwind Labs Jan 2024 - Present
• Rebuilt the checkout flow in React and TypeScript, cutting median load time from 3.1s to 1.4s
• Introduced a shared component library used across 4 product teams
Software Engineering Intern - Blue Harbor Jun 2023 - Dec 2023
• Fixed 40+ accessibility issues flagged in an audit

PROJECTS
Split Ledger React, Node.js, PostgreSQL
• Expense-sharing app with real-time balances and CSV export

EDUCATION
B.E. in Computer Engineering - Savitribai Phule Pune University 2019 - 2023

SKILLS
React, TypeScript, JavaScript, Node.js, PostgreSQL, Git`;

const pdfExport = `PRIYA SHARMA
Software Engineer
priya.sharma@example.com | +91 98765 43210 | Pune, India | github.com/priya

EXPERIENCE
Software Engineer at Acme Systems
Jan 2022 – Present
Remote
• Built a billing service in Go serving 2M requests a day
• Cut p99 latency from 800ms to 120ms

Intern, Data Labs | Jun 2021 – Dec 2021
• Wrote ETL jobs in Python

EDUCATION
B.Tech in Computer Science, Pune University, 2017 – 2021

SKILLS
Languages: Go, Python, SQL
Tools: Docker, Kubernetes

AWARDS
• Employee of the month, March 2023`;

describe('import reads a resume the builder exported', () => {
  const result = parseResumeText(builderExport);
  it('fills the contact block without inventing a phone number', () => {
    assert.equal(result.resume.basics.name, 'Shobhit Gupta');
    assert.equal(result.resume.basics.title, 'Your headline');
    assert.equal(result.resume.basics.email, 'you@example.com');
    assert.equal(result.resume.basics.phone, '');
    assert.equal(result.resume.basics.location, 'City, Country');
    assert.equal(result.resume.basics.links, 'linkedin.com/in/your-name');
    assert.ok(result.warnings.some(warning => /phone/i.test(warning)));
  });
  it('splits roles, dates and bullets back into their fields', () => {
    assert.equal(result.resume.experience.length, 2);
    assert.deepEqual(
      { role: result.resume.experience[0].role, company: result.resume.experience[0].company, start: result.resume.experience[0].start, end: result.resume.experience[0].end },
      { role: 'Frontend Engineer', company: 'Northwind Labs', start: 'Jan 2024', end: 'Present' },
    );
    assert.equal(result.resume.experience[0].bullets.split('\n').length, 2);
    assert.equal(result.resume.experience[1].company, 'Blue Harbor');
  });
  it('keeps project name and technology list apart', () => {
    assert.equal(result.resume.projects[0].name, 'Split Ledger');
    assert.equal(result.resume.projects[0].tech, 'React, Node.js, PostgreSQL');
  });
  it('reads degree, school and years', () => {
    assert.deepEqual(result.resume.education[0], { school: 'Savitribai Phule Pune University', degree: 'B.E. in Computer Engineering', start: '2019', end: '2023', details: '' });
  });
  it('keeps the summary and the skill list it found', () => {
    assert.match(result.resume.basics.summary, /short summary/);
    assert.equal(result.resume.skills.split(',').length, 6);
    assert.equal(result.found.summary, true);
  });
});

describe('import reads a typical exported PDF', () => {
  const result = parseResumeText(pdfExport);
  it('title-cases an all-caps name and keeps the contact line readable', () => {
    assert.equal(result.resume.basics.name, 'Priya Sharma');
    assert.equal(result.resume.basics.title, 'Software Engineer');
    assert.equal(result.resume.basics.phone, '+91 98765 43210');
    assert.equal(result.resume.basics.location, 'Pune, India');
    assert.equal(result.resume.basics.links, 'github.com/priya');
  });
  it('reads a location printed under the dates', () => {
    assert.equal(result.resume.experience[0].location, 'Remote');
    assert.equal(result.resume.experience[0].company, 'Acme Systems');
    assert.equal(result.resume.experience[0].bullets.split('\n').length, 2);
  });
  it('reads "role, company | dates" as one role', () => {
    assert.equal(result.resume.experience[1].role, 'Intern');
    assert.equal(result.resume.experience[1].company, 'Data Labs');
    assert.equal(result.resume.experience[1].end, 'Dec 2021');
  });
  it('strips label prefixes from a grouped skills list', () => {
    assert.equal(result.resume.skills, 'Go, Python, SQL, Docker, Kubernetes');
  });
  it('keeps an unknown section for the person instead of dropping it', () => {
    const awards = result.other.find(group => group.heading === 'AWARDS');
    assert.ok(awards, 'AWARDS section is reported');
    assert.match(awards.text, /Employee of the month/);
    assert.ok(!JSON.stringify(result.resume).includes('Employee of the month'));
  });
});

describe('import does not guess', () => {
  it('returns an empty resume and says so for empty or non-text input', () => {
    for (const input of ['', '   \n\n ', null, undefined, 42]) {
      const result = parseResumeText(input);
      assert.equal(importIsEmpty(result.resume), true);
      assert.match(result.warnings[0], /nothing was imported/i);
    }
  });
  it('does not read a year range as a phone number', () => {
    const result = parseResumeText('Jane Doe\njane@example.com\n\nEXPERIENCE\nAnalyst - Acme\n2021 - 2023\n• Built reports');
    assert.equal(result.resume.basics.phone, '');
  });
  it('leaves dates empty rather than inventing them', () => {
    const result = parseResumeText('Jane Doe\n\nEXPERIENCE\nAnalyst - Acme\n• Built reports for 3 teams');
    assert.equal(result.resume.experience[0].start, '');
    assert.equal(result.resume.experience[0].end, '');
    assert.ok(result.warnings.some(warning => /no readable dates/i.test(warning)));
  });
  it('reports nothing found when the text has no roles or projects', () => {
    const result = parseResumeText('Jane Doe\njane@example.com\n\nSUMMARY\nFrontend engineer.');
    assert.equal(result.resume.experience.length, 0);
    assert.ok(result.warnings.some(warning => /No roles or projects/i.test(warning)));
  });
  it('keeps the text it was given unchanged', () => {
    const input = pdfExport;
    parseResumeText(input);
    assert.equal(input, pdfExport);
  });
  it('reads roles from date lines when a file has no headings, and keeps the rest', () => {
    const result = parseResumeText('John Doe\njohn@example.com\n\nFrontend Developer, Globex\nJan 2020 - Mar 2022\n• Built dashboards\n\nLanguages spoken: English, Hindi');
    assert.equal(result.resume.experience.length, 1);
    assert.equal(result.resume.experience[0].company, 'Globex');
    assert.match(result.other.map(group => group.text).join('\n'), /Languages spoken/);
    assert.ok(result.warnings.some(warning => /No section headings/i.test(warning)));
  });
  it('stops at the documented limits', () => {
    const roles = Array.from({ length: 250 }, (_, index) => `Engineer - Company ${index}\nJan 2020 - Feb 2021\n• Did work`).join('\n');
    assert.equal(parseResumeText(`Jane Doe\n\nEXPERIENCE\n${roles}`).resume.experience.length, IMPORT_LIMITS.MAX_ROWS);
    assert.equal(parseResumeText('x'.repeat(IMPORT_LIMITS.MAX_TEXT + 5000)).stats.lines >= 0, true);
  });
});

describe('import reads a PDF that lost its bullet glyphs', () => {
  const result = parseResumeText(`PRIYA SHARMA
Software Engineer
priya.sharma@example.com | +91 98765 43210 | Pune, India

EXPERIENCE
Software Engineer at Acme Systems
Jan 2022 - Present
Remote
Built a billing service in Go serving 2M requests a day
Cut p99 latency from 800ms to 120ms by batching writes
Intern, Data Labs
Jun 2021 - Dec 2021
Wrote ETL jobs in Python for a 30GB daily feed`);
  it('keeps plain lines as bullets of the role above them', () => {
    assert.equal(result.resume.experience.length, 2);
    assert.equal(result.resume.experience[0].bullets.split('\n').length, 2);
    assert.equal(result.resume.experience[0].location, 'Remote');
    assert.equal(result.resume.experience[1].company, 'Data Labs');
    assert.equal(result.resume.experience[1].bullets, 'Wrote ETL jobs in Python for a 30GB daily feed');
  });
});
