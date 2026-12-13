// Reads resume text (a PDF export, a .txt file or a paste) and fills the builder's fields.
// Every rule here is a guess about layout, so the result is shown for review before it
// replaces a draft. Nothing is invented: a field stays empty when the text does not say it.

const MAX_TEXT = 200000;
const MAX_ROWS = 200;
const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec';
const DATE_TOKEN = `(?:(?:${MONTHS})[a-z]*\\.?\\s*\\d{4}|\\d{1,2}\\/\\d{4}|\\d{4})`;
const DATE_RANGE = new RegExp(`(${DATE_TOKEN})\\s*(?:-|–|—|to|until|through)\\s*(${DATE_TOKEN}|present|current|now|ongoing|today)`, 'i');
const OPEN_END = /^(present|current|now|ongoing|today)$/i;
const BULLET = /^(?:[•▪◦●○‣∙·*+–—-])\s+/;
// Bounded quantifiers: an unbounded [..]+ before "@" backtracks quadratically on long text.
const EMAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,4}/;
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const LINK = /(?:(?:https?:\/\/|www\.)[^\s|•·,;)]+)|(?:(?:linkedin|github|gitlab|behance|dribbble|medium|twitter)\.com\/[^\s|•·,;)]+)/gi;
const LINK_TEST = /(?:https?:\/\/|www\.|linkedin\.com|github\.com|gitlab\.com)/i;
const ROLE_WORD = /(engineer|developer|intern|analyst|manager|designer|consultant|architect|scientist|associate|specialist|officer|founder|freelanc|administrator|director|programmer|tester|devops|sde|swe|lead|head)\b/i;
const COMPANY_WORD = /(labs?\b|inc\b|ltd\b|llc\b|pvt\b|technolog|solutions?\b|systems?\b|services?\b|consulting|corp\b|company\b|studio\b|media\b|software\b|infotech|group\b|bank\b|hospital|ventures?|foundation)/i;
const SKILL_WORD = new Set('react react.js next.js vue angular svelte javascript typescript html css sass tailwind redux node.js node express nestjs python django flask fastapi java spring kotlin swift c++ c# .net go golang rust php laravel ruby rails sql mysql postgresql postgres mongodb redis graphql rest docker kubernetes aws azure gcp firebase supabase git github jest cypress playwright webpack vite figma linux'.split(' '));
const DEGREE = /(b\.?\s?e\.?\b|b\.?\s?tech|bachelor|b\.?\s?sc|b\.?\s?com|b\.?\s?a\.?\b|m\.?\s?tech|master|mba|m\.?\s?sc|m\.?\s?com|ph\.?\s?d|diploma|high school|senior secondary|higher secondary|intermediate|12th|10th|hsc|ssc|bca|mca)/i;
const SCHOOL = /(university|college|institute|school|academy|polytechnic|\biit\b|\bnit\b|\bbits\b|vidyalaya|vidyapeeth|mandir)/i;

const SECTIONS = [
  ['summary', /^(?:(?:professional|career|executive|personal)\s+)?(?:summary|profile|objective|about(?:\s+me)?)$/i],
  ['experience', /^(?:(?:work|professional|relevant|industry|employment|job)\s+)?(?:experience|employment(?:\s+history)?|work\s+history|internships?)$/i],
  ['projects', /^(?:(?:personal|key|academic|side|selected|major|technical|notable)\s+)?(?:projects?|portfolio)$/i],
  ['education', /^(?:education|academics?|academic\s+(?:background|qualifications)|educational\s+qualifications)$/i],
  ['skills', /^(?:(?:technical|core|key|professional|other)\s+)?(?:skills|technologies|tech\s+stack|competencies|core\s+competencies|proficiencies|areas\s+of\s+expertise)$/i],
  ['certifications', /^(?:certifications?|certificates?|licen[cs]es?|courses?|trainings?|workshops?)$/i],
];

const emptyBasics = () => ({ name: '', title: '', email: '', phone: '', location: '', links: '', summary: '' });
const emptyExperience = () => ({ role: '', company: '', location: '', start: '', end: '', bullets: '' });
const emptyProject = () => ({ name: '', link: '', tech: '', bullets: '' });
const emptyEducation = () => ({ school: '', degree: '', start: '', end: '', details: '' });

const cleanLine = line => String(line).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const stripBullet = line => line.replace(BULLET, '').trim();
const trimEdges = text => text.replace(/^[\s|·,;:–—-]+|[\s|·,;:–—-]+$/g, '').trim();
const junkLine = line => !line || /^page\s*\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(line) || /^\d{1,3}$/.test(line) || /^[-–—_\s]+$/.test(line);
const normDate = value => {
  const text = cleanLine(value);
  return OPEN_END.test(text) ? 'Present' : text;
};

function looksLikeName(line) {
  const text = cleanLine(line);
  if (text.length < 3 || text.length > 60) return false;
  if (/[@\d]|https?:|www\.|\||·/.test(text)) return false;
  if (/^(resume|curriculum vitae|cv|contact|contact details|profile)$/i.test(text)) return false;
  const words = text.split(' ');
  if (words.length < 2 || words.length > 5) return false;
  return words.every(word => /^[A-Za-z][A-Za-z.'-]*$/.test(word));
}

const titleCase = text => (/^[A-Z\s.'-]+$/.test(text) ? text.toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase()) : text);

function looksLikeLocation(line) {
  const text = cleanLine(line);
  if (!text || text.length > 48) return false;
  if (/[@\d]|https?:|www\.|\||·/.test(text)) return false;
  if (ROLE_WORD.test(text) || COMPANY_WORD.test(text)) return false;
  const parts = text.split(',').map(part => part.trim()).filter(Boolean);
  if (!parts.length || parts.length > 3) return false;
  return parts.every(part => /^[A-Za-z][A-Za-z .'-]*$/.test(part));
}

function looksLikeTitle(line) {
  const text = cleanLine(line);
  if (!text || text.length > 70) return false;
  if (/[@\d]|https?:|www\.|\||·/.test(text)) return false;
  return text.split(' ').length <= 8;
}

function headingKind(line) {
  const text = trimEdges(cleanLine(line).replace(/[:.]+$/, ''));
  if (!text || text.length > 46) return null;
  const base = text.split(/\s*(?:&|\/|\+|,)\s*/)[0].trim();
  for (const [id, pattern] of SECTIONS) if (pattern.test(base)) return { id, label: text };
  const upper = base === base.toUpperCase() && /^[A-Za-z][A-Za-z .'-]*$/.test(base);
  if (upper && base.split(' ').length <= 4) return { id: 'other', label: text };
  return null;
}

function takePhone(text) {
  const matches = text.match(new RegExp(PHONE.source, 'g')) || [];
  for (const raw of matches) {
    const value = raw.replace(/^[\s.-]+|[\s.-]+$/g, '');
    const digits = value.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) continue;
    if (/^(?:19|20)\d{2}\s*[-–—]\s*(?:19|20)\d{2}$/.test(value)) continue;
    return value;
  }
  return '';
}

function splitOn(text, separators) {
  for (const separator of separators) {
    const at = text.toLowerCase().indexOf(separator);
    if (at > 0) {
      const left = text.slice(0, at).trim(), right = text.slice(at + separator.length).trim();
      if (left && right) return [left, right];
    }
  }
  return [text.trim()];
}

function splitRoleCompany(text) {
  const clean = trimEdges(text);
  if (!clean) return { role: '', company: '' };
  const parts = splitOn(clean, [' at ', ' | ', ' · ', ' — ', ' – ', ' - ', ', ']);
  if (parts.length > 1) return { role: parts[0], company: parts[1] };
  if (ROLE_WORD.test(clean)) return { role: clean, company: '' };
  if (COMPANY_WORD.test(clean)) return { role: '', company: clean };
  return { role: clean, company: '' };
}

function splitDegreeSchool(text) {
  const clean = trimEdges(text);
  if (!clean) return { degree: '', school: '' };
  const parts = splitOn(clean, [' | ', ' · ', ' — ', ' – ', ', ', ' - ']);
  if (parts.length > 1) {
    const [first, second] = parts;
    if (DEGREE.test(first) && !SCHOOL.test(first)) return { degree: first, school: second };
    if (SCHOOL.test(first) && !DEGREE.test(first)) return { degree: second, school: first };
    return DEGREE.test(first) ? { degree: first, school: second } : { degree: second, school: first };
  }
  if (DEGREE.test(clean)) return { degree: clean, school: '' };
  if (SCHOOL.test(clean)) return { degree: '', school: clean };
  return { degree: '', school: clean };
}

// A line of prose is a bullet even when the PDF lost its bullet glyph, which is common.
const looksLikeProse = line => line.split(' ').filter(Boolean).length >= 6 || /[.;:]$/.test(line);

// Groups a section's lines into entries: heading lines followed by their bullet lines.
function groupBlocks(lines) {
  const blocks = [];
  let current = null;
  const start = line => { current = { head: line ? [line] : [], bullets: [] }; blocks.push(current); };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const nextHasDate = Boolean(lines[index + 1] && DATE_RANGE.test(lines[index + 1]));
    if (BULLET.test(line)) {
      if (!current) start('');
      current.bullets.push(stripBullet(line));
      continue;
    }
    if (!current) { start(line); continue; }
    const hasDate = current.head.some(head => DATE_RANGE.test(head));
    if (current.bullets.length || hasDate) {
      // "Remote" or "Bengaluru, India" printed under a date line still belongs to that entry.
      if (!current.bullets.length && hasDate && looksLikeLocation(line)) { current.head.push(line); continue; }
      // Prose continues the entry; a short line, or one introducing a date, starts the next one.
      if (looksLikeProse(line) && !nextHasDate && !DATE_RANGE.test(line)) { current.bullets.push(stripBullet(line)); continue; }
      start(line);
      continue;
    }
    if (current.head.length >= 3) { start(line); continue; }
    current.head.push(line);
  }
  return blocks;
}

function readHead(head) {
  const entry = { start: '', end: '', text: '', location: '', extra: [] };
  for (const line of head) {
    const match = DATE_RANGE.exec(line);
    if (match && !entry.start && !entry.end) {
      entry.start = normDate(match[1]);
      entry.end = normDate(match[2]);
      const rest = trimEdges(`${line.slice(0, match.index)} ${line.slice(match.index + match[0].length)}`);
      if (rest) entry.text = entry.text ? `${entry.text} ${rest}` : rest;
      continue;
    }
    if (!entry.text) { entry.text = trimEdges(line); continue; }
    if (!entry.location && looksLikeLocation(line)) { entry.location = cleanLine(line); continue; }
    entry.extra.push(cleanLine(line));
  }
  return entry;
}

function experienceFromBlock(block) {
  const head = readHead(block.head);
  const { role, company } = splitRoleCompany(head.text);
  const bullets = [...head.extra, ...block.bullets];
  return {
    entry: { ...emptyExperience(), role, company, location: head.location, start: head.start, end: head.end, bullets: bullets.join('\n').slice(0, 8000) },
    dated: Boolean(head.start || head.end),
  };
}

function educationFromBlock(block) {
  const head = readHead(block.head);
  const { degree, school } = splitDegreeSchool(head.text);
  let start = head.start, end = head.end;
  let yearNote = false;
  if (!start && !end) {
    const year = /(?:19|20)\d{2}/.exec(`${head.text} ${head.extra.join(' ')}`);
    if (year) { end = year[0]; yearNote = true; }
  }
  const details = [...head.extra, ...block.bullets].filter(Boolean).join('\n');
  return { entry: { ...emptyEducation(), school, degree, start, end, details: details.slice(0, 2000) }, yearNote };
}

function projectFromBlock(block) {
  const line = block.head[0] || '';
  const links = line.match(LINK) || [];
  const withoutLink = links.length ? line.replace(links[0], ' ').replace(/\s+/g, ' ').trim() : line;
  let parts = splitOn(trimEdges(withoutLink), [' | ', ' · ', ' — ', ' – ', ' - ']);
  if (parts.length === 1 && parts[0].includes(',')) {
    const at = parts[0].indexOf(',');
    parts = [parts[0].slice(0, at).trim(), parts[0].slice(at + 1).trim()];
  }
  // "Split Ledger React, Node.js" and "Split Ledger — React, Node.js" both end up as a name
  // plus a technology list; move trailing technology words out of the name.
  const nameWords = trimEdges(parts[0] || '').split(' ').filter(Boolean);
  const moved = [];
  while (nameWords.length > 1 && SKILL_WORD.has(nameWords[nameWords.length - 1].toLowerCase().replace(/[.,;]$/, ''))) moved.unshift(nameWords.pop());
  const name = nameWords.join(' ');
  const tech = [...moved, ...parts.slice(1)].filter(Boolean).join(', ').slice(0, 200);
  const extra = block.head.slice(1).filter(head => head !== line);
  const bullets = [...extra, ...block.bullets].join('\n').slice(0, 8000);
  return { ...emptyProject(), name, link: links[0] || '', tech, bullets };
}

function skillsFromLines(lines) {
  const items = lines.map(stripBullet).join(', ')
    .split(/[,;|·•]+/)
    .map(item => trimEdges(item).replace(/^(?:languages?|frameworks?|tools?|databases?|libraries|platforms?|other)\s*:\s*/i, ''))
    .map(item => item.trim())
    .filter(item => item && item.length <= 60);
  return Array.from(new Set(items)).slice(0, 60).join(', ').slice(0, 2000);
}

function parseSections(lines, resume, state) {
  const buckets = new Map();
  let current = null;
  for (const line of lines) {
    const heading = headingKind(line);
    if (heading) {
      state.headings.push(heading.label);
      current = heading;
      if (current.id === 'other') state.other.push({ heading: heading.label, lines: [] });
      continue;
    }
    if (!current) { state.orphans.push(line); continue; }
    if (current.id === 'other') { state.other[state.other.length - 1].lines.push(line); continue; }
    if (!buckets.has(current.id)) buckets.set(current.id, []);
    buckets.get(current.id).push(line);
  }

  if (buckets.has('summary')) resume.basics.summary = buckets.get('summary').map(stripBullet).join(' ').slice(0, 1200).trim();
  if (buckets.has('skills')) resume.skills = skillsFromLines(buckets.get('skills'));
  if (buckets.has('certifications')) resume.certifications = buckets.get('certifications').map(stripBullet).filter(Boolean).join('\n').slice(0, 2000);
  if (buckets.has('experience')) {
    for (const block of groupBlocks(buckets.get('experience')).slice(0, MAX_ROWS)) {
      const { entry, dated } = experienceFromBlock(block);
      if (!entry.role && !entry.company && !entry.bullets) continue;
      if (!dated) state.undatedRoles += 1;
      resume.experience.push(entry);
    }
  }
  if (buckets.has('projects')) {
    for (const block of groupBlocks(buckets.get('projects')).slice(0, MAX_ROWS)) {
      const project = projectFromBlock(block);
      if (!project.name && !project.bullets) continue;
      resume.projects.push(project);
    }
  }
  if (buckets.has('education')) {
    for (const block of groupBlocks(buckets.get('education')).slice(0, MAX_ROWS)) {
      const { entry, yearNote } = educationFromBlock(block);
      if (!entry.school && !entry.degree) continue;
      if (yearNote) state.singleYearEducation += 1;
      resume.education.push(entry);
    }
  }
  return buckets;
}

export function parseResumeText(input) {
  const resume = { basics: emptyBasics(), experience: [], projects: [], education: [], skills: '', certifications: '' };
  const warnings = [];
  const state = { headings: [], other: [], orphans: [], undatedRoles: 0, singleYearEducation: 0 };
  const text = typeof input === 'string' ? input.slice(0, MAX_TEXT) : '';
  const lines = text.split(/\r?\n/).map(cleanLine).filter(line => !junkLine(line));

  if (!lines.length) {
    return { resume, found: describe(resume), warnings: ['That text was empty, so nothing was imported.'], other: [], stats: { words: 0, lines: 0, headings: [] } };
  }

  const knownHeading = line => { const heading = headingKind(line); return Boolean(heading && heading.id !== 'other'); };
  const firstHeading = lines.findIndex(knownHeading);
  let headerEnd = firstHeading;
  if (firstHeading === -1) {
    // Without headings, the top of the file is the name and contact block. Stop at the
    // first dated line or bullet, keeping the role title that introduces it.
    let cut = lines.findIndex(line => DATE_RANGE.test(line) || BULLET.test(line));
    if (cut === -1) cut = Math.min(lines.length, 4);
    else if (cut > 0 && cut < 4) {
      const before = lines[cut - 1];
      if (!EMAIL.test(before) && !LINK_TEST.test(before) && !takePhone(before) && !looksLikeName(before)) cut -= 1;
    }
    headerEnd = cut;
  }
  const header = lines.slice(0, headerEnd);
  const body = lines.slice(headerEnd);
  const headerText = header.join(' | ');

  const isContactLine = line => /[@|·•]/.test(line) || LINK_TEST.test(line) || Boolean(takePhone(line));
  const nameLine = header.find(looksLikeName);
  if (nameLine) resume.basics.name = titleCase(nameLine);
  const email = EMAIL.exec(headerText);
  if (email) resume.basics.email = email[0];
  resume.basics.phone = takePhone(headerText);
  const links = Array.from(new Set((headerText.match(LINK) || []).map(link => link.replace(/[.,;]+$/, ''))));
  if (links.length) resume.basics.links = links.slice(0, 4).join(' · ');
  // A place is only read from a comma form like "Pune, India"; a bare word could be anything.
  const contactParts = header.flatMap(line => line.split(/[|·•]+/).map(trimEdges)).filter(Boolean);
  const locationText = contactParts.find(part => part.includes(',') && !EMAIL.test(part) && !LINK_TEST.test(part) && !takePhone(part) && looksLikeLocation(part))
    || header.find(line => line !== nameLine && line.includes(',') && looksLikeLocation(line));
  if (locationText) resume.basics.location = cleanLine(locationText);
  const titleLine = header.find(line => line !== nameLine && line !== locationText && !isContactLine(line) && looksLikeTitle(line));
  if (titleLine) resume.basics.title = cleanLine(titleLine);

  const leftovers = header.filter(line => line !== nameLine && line !== titleLine && !isContactLine(line) && !looksLikeLocation(line));
  if (leftovers.length) state.other.push({ heading: 'Top of the file', lines: leftovers });

  if (firstHeading === -1) {
    // No headings: date lines are the only reliable structure, so read the body as roles
    // and keep everything else for the person to place.
    for (const block of groupBlocks(body).slice(0, MAX_ROWS)) {
      const { entry, dated } = experienceFromBlock(block);
      if (dated && (entry.role || entry.company || entry.bullets)) { resume.experience.push(entry); continue; }
      state.other.push({ heading: 'Unassigned lines', lines: [...block.head, ...block.bullets] });
    }
    warnings.push('No section headings like EXPERIENCE or EDUCATION were found. Roles were detected from date lines; anything else is listed below for you to place.');
  } else {
    parseSections(body, resume, state);
    if (state.orphans.length) state.other.push({ heading: 'Lines before the first section', lines: state.orphans });
  }

  if (!resume.basics.email) warnings.push('No email address was found. Add one so a reader can reply.');
  if (!resume.basics.phone) warnings.push('No phone number was found. Add one, or remove the field if you prefer.');
  if (!resume.experience.length && !resume.projects.length) warnings.push('No roles or projects were found. Add them in the editor.');
  if (state.undatedRoles) warnings.push(`${state.undatedRoles} ${state.undatedRoles === 1 ? 'role has' : 'roles have'} no readable dates. Add them in the editor.`);
  if (state.singleYearEducation) warnings.push('An education entry showed only one year. Check whether it is the start or the end year.');
  if (lines.length > 400) warnings.push('This file is long for a resume. Check that each entry landed in the right field.');

  const other = state.other
    .map(group => ({ heading: group.heading, lines: group.lines.filter(Boolean), text: group.lines.filter(Boolean).join('\n').slice(0, 4000) }))
    .filter(group => group.lines.length);

  return {
    resume,
    found: describe(resume),
    warnings,
    other,
    stats: { words: (text.match(/[A-Za-z0-9][A-Za-z0-9+#.'/-]*/g) || []).length, lines: lines.length, headings: state.headings },
  };
}

export function describe(resume) {
  const skills = resume.skills ? resume.skills.split(',').filter(item => item.trim()).length : 0;
  return {
    name: resume.basics.name,
    title: resume.basics.title,
    email: resume.basics.email,
    phone: resume.basics.phone,
    location: resume.basics.location,
    links: resume.basics.links,
    summary: Boolean(resume.basics.summary),
    experience: resume.experience.length,
    projects: resume.projects.length,
    education: resume.education.length,
    skills,
    certifications: resume.certifications ? resume.certifications.split('\n').filter(Boolean).length : 0,
  };
}

export function importIsEmpty(resume) {
  const found = describe(resume);
  return !found.name && !found.email && !found.phone && !found.experience && !found.projects && !found.education && !found.skills;
}

export const IMPORT_LIMITS = { MAX_TEXT, MAX_ROWS };
