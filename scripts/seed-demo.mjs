#!/usr/bin/env node
/**
 * Local demo seed. Run against an EMPTY, freshly-migrated local database
 * with the backend running on http://localhost:5000:
 *
 *   node scripts/seed-demo.mjs            (empty DB only)
 *   node scripts/seed-demo.mjs --reset    (wipes every table first)
 *
 * Everything goes through the real API (so domain rules apply), except:
 *   - invitation tokens are read from Postgres (dev email is console-only)
 *   - a final SQL pass backdates history (closed sprints, ticket ages, deal
 *     dates) so charts have a realistic shape instead of "all happened today".
 *
 * All demo accounts share the password below.
 */
import { execFileSync } from 'node:child_process';

const API = process.env.SEED_API ?? 'http://localhost:5000/api/v1';
const DB_CONTAINER = process.env.SEED_DB_CONTAINER ?? 'pm-platform-db-1';
const PASSWORD = 'Demo1234!';

const PEOPLE = {
  alex:   { email: 'admin@demo.test',  fullName: 'Alex Morgan',  orgRole: 'Owner'  },
  priya:  { email: 'priya@demo.test',  fullName: 'Priya Shah',   orgRole: 'Admin'  },
  marcus: { email: 'marcus@demo.test', fullName: 'Marcus Lee',   orgRole: 'Member' },
  sofia:  { email: 'sofia@demo.test',  fullName: 'Sofia Garcia', orgRole: 'Member' },
  jordan: { email: 'jordan@demo.test', fullName: 'Jordan Kim',   orgRole: 'Guest'  },
};

// ---------------------------------------------------------------- helpers

const DAY = 86_400_000;
const today = new Date();
today.setUTCHours(12, 0, 0, 0);
const daysFromNow = (n) => new Date(today.getTime() + n * DAY);
const iso = (d) => d.toISOString();
const dateOnly = (d) => d.toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (arr, i) => arr[i % arr.length];

let requestCount = 0;

async function call(who, method, path, body, { form = false, allowFail = false } = {}) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const headers = {};
    if (who?.token) headers.Authorization = `Bearer ${who.token}`;
    let payload;
    if (form) {
      payload = new FormData();
      for (const [k, v] of Object.entries(body)) payload.append(k, v);
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    requestCount++;
    const res = await fetch(API + path, { method, headers, body: payload });
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after') ?? 5);
      await sleep((wait + 1) * 1000);
      continue;
    }
    if (res.status === 401 && who?.password && attempt === 0) {
      await login(who);
      continue;
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const msg = `${method} ${path} -> ${res.status} ${data?.title ?? ''} ${data?.detail ?? text}`;
      if (allowFail) { console.warn('  ! ' + msg); return null; }
      throw new Error(msg);
    }
    return data;
  }
  throw new Error(`${method} ${path} kept getting rate limited`);
}

async function login(who) {
  const r = await call(null, 'POST', '/auth/login', { email: who.email, password: who.password });
  who.token = r.accessToken;
}

function psql(sql) {
  return execFileSync('docker', ['exec', '-i', '-e', 'PGOPTIONS=-c client_min_messages=warning', DB_CONTAINER,
    'psql', '-U', 'pmuser', '-d', 'pmplatform', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql],
  { encoding: 'utf8' }).trim();
}

const sqlStr = (s) => `'${String(s).replace(/'/g, "''")}'`;

// ---------------------------------------------------------------- 1. users + org

async function seedPeople() {
  console.log('Users…');
  for (const p of Object.values(PEOPLE)) {
    p.password = PASSWORD;
    const r = await call(null, 'POST', '/auth/register',
      { email: p.email, password: PASSWORD, fullName: p.fullName });
    p.id = r.userId;
    p.token = r.accessToken;
  }
  const { alex } = PEOPLE;
  console.log('Organization…');
  const org = await call(alex, 'POST', '/orgs', { Name: 'Acme Corp' }, { form: true });

  for (const p of Object.values(PEOPLE)) {
    if (p === alex) continue;
    await call(alex, 'POST', `/orgs/${org.slug}/invitations`, { email: p.email, role: p.orgRole });
    const token = psql(`SELECT "Token" FROM invitations WHERE "Email" = ${sqlStr(p.email)} AND "AcceptedAt" IS NULL LIMIT 1`);
    await call(p, 'POST', `/invitations/${token}/accept`);
  }
  return org;
}

async function createProject(org, name, type, members, targetDays) {
  const { alex } = PEOPLE;
  const project = await call(alex, 'POST', `/orgs/${org.slug}/projects`, {
    name, type, aiControlMode: 'Suggest', targetDate: targetDays ? iso(daysFromNow(targetDays)) : null,
  });
  for (const [person, role] of members) {
    await call(alex, 'POST', `/projects/${project.id}/members`, { userId: PEOPLE[person].id, role });
  }
  return project;
}

// ---------------------------------------------------------------- 2. engineering

const ENG_EPICS = [
  { title: 'Authentication & onboarding', color: '#5B6AF0', owner: 'priya', start: -52, end: -10, status: 'Done',
    tasks: ['Email + password sign-up', 'Social login (Google, Apple)', 'Onboarding carousel', 'Forgot password flow', 'Session refresh on resume', 'Biometric unlock'] },
  { title: 'Offline sync', color: '#4FD1E0', owner: 'marcus', start: -24, end: 18, status: 'InProgress',
    tasks: ['Local SQLite cache', 'Conflict resolution strategy', 'Background sync worker', 'Sync status indicator', 'Retry queue with backoff', 'Offline banner', 'Sync telemetry'] },
  { title: 'Payments', color: '#E0A23A', owner: 'alex', start: -10, end: 32, status: 'InProgress',
    tasks: ['Stripe SDK integration', 'Saved cards', 'Apple Pay / Google Pay', 'Receipts screen', 'Refund handling', 'PCI review checklist'] },
  { title: 'Push notifications', color: '#C77BFF', owner: 'sofia', start: 5, end: 40, status: 'Planning',
    tasks: ['APNs + FCM setup', 'Notification preferences', 'Deep links from notifications', 'Quiet hours'] },
  { title: 'Performance & stability', color: '#3FB984', owner: 'priya', start: -40, end: 45, status: 'InProgress',
    tasks: ['Cold start under 1.5s', 'Crash-free rate dashboard', 'Image cache tuning', 'Reduce bundle size', 'Fix memory leak on list screens'] },
];

const PRIORITIES = ['High', 'Medium', 'Low', 'Urgent', 'Medium', 'High'];
const POINTS = [3, 5, 2, 8, 3, 1, 5, 13, 2, 3];
const ENG_ASSIGNEES = ['priya', 'marcus', 'sofia', 'alex', 'marcus', 'sofia'];

async function seedEngineering(org) {
  console.log('Engineering project…');
  const { alex } = PEOPLE;
  const p = await createProject(org, 'Mobile App v2', 'Engineering',
    [['priya', 'TeamLead'], ['marcus', 'Contributor'], ['sofia', 'Contributor'], ['jordan', 'Viewer']], 50);

  const labels = {};
  for (const [name, color] of [['bug', 'danger'], ['feature', 'accent'], ['tech-debt', 'warning'], ['ux', 'rose']]) {
    labels[name] = (await call(alex, 'POST', `/projects/${p.id}/labels`, { name, color })).id;
  }

  // Epics + tasks
  const allTasks = [];
  let n = 0;
  for (const e of ENG_EPICS) {
    const epic = await call(alex, 'POST', `/projects/${p.id}/epics`, {
      title: e.title, description: `${e.title} for the v2 release.`, ownerId: PEOPLE[e.owner].id, color: e.color,
    });
    await call(alex, 'PATCH', `/projects/${p.id}/epics/${epic.id}/dates`,
      { startDate: dateOnly(daysFromNow(e.start)), endDate: dateOnly(daysFromNow(e.end)) }, { allowFail: true });
    if (e.status !== 'Planning') {
      await call(alex, 'PATCH', `/epics/${epic.id}`, { status: e.status, riskFlag: e.title === 'Payments' }, { allowFail: true });
    }
    e.id = epic.id;
    for (const title of e.tasks) {
      const who = PEOPLE[pick(ENG_ASSIGNEES, n)];
      const task = await call(alex, 'POST', `/projects/${p.id}/tasks`, {
        title,
        description: `Implement **${title.toLowerCase()}** as part of ${e.title}.`,
        priority: pick(PRIORITIES, n),
        storyPoints: pick(POINTS, n),
        epicId: epic.id,
        assigneeId: who.id,
        reviewerId: who === PEOPLE.priya ? PEOPLE.marcus.id : PEOPLE.priya.id,
        dueDate: iso(daysFromNow(e.start + 7 + (n % 20))),
        acceptanceCriteria: ['Works on iOS and Android', 'Covered by tests', 'Reviewed by design'],
      });
      allTasks.push({ ...task, epic: e, assignee: who });
      const lbl = title.match(/fix|leak|crash/i) ? 'bug' : n % 5 === 0 ? 'tech-debt' : n % 3 === 0 ? 'ux' : 'feature';
      await call(alex, 'PUT', `/tasks/${task.id}/labels`, { labelIds: [labels[lbl]] });
      n++;
    }
  }

  await call(alex, 'POST', `/projects/${p.id}/epics/${ENG_EPICS[2].id}/dependencies`, { dependsOnEpicId: ENG_EPICS[0].id }, { allowFail: true });
  await call(alex, 'POST', `/projects/${p.id}/milestones`, { title: 'Beta to TestFlight', date: dateOnly(daysFromNow(12)), color: '#5B6AF0', epicId: ENG_EPICS[1].id });
  await call(alex, 'POST', `/projects/${p.id}/milestones`, { title: 'v2.0 public launch', date: dateOnly(daysFromNow(48)), color: '#3FB984' });

  // Sprints: 3 closed (history for velocity), 1 active, 1 planned.
  const auth = ENG_EPICS[0].id, perf = ENG_EPICS[4].id, sync = ENG_EPICS[1].id, pay = ENG_EPICS[2].id;
  const byEpic = (id) => allTasks.filter((t) => t.epic.id === id);
  const pool = {
    s1: byEpic(auth).slice(0, 3).concat(byEpic(perf).slice(0, 1)),
    s2: byEpic(auth).slice(3, 6).concat(byEpic(perf).slice(1, 2)),
    s3: byEpic(sync).slice(0, 3).concat(byEpic(perf).slice(2, 3)),
    s4: byEpic(sync).slice(3, 7).concat(byEpic(pay).slice(0, 3)).concat(byEpic(perf).slice(3, 4)),
    s5: byEpic(pay).slice(3, 5),
  };
  const sprintDefs = [
    ['Sprint 21', -52, -39, 'closed', pool.s1, 0],
    ['Sprint 22', -38, -25, 'closed', pool.s2, 0],
    ['Sprint 23', -24, -11, 'closed', pool.s3, 1],
    ['Sprint 24', -10, 4, 'active', pool.s4, 0],
    ['Sprint 25', 5, 18, 'planned', pool.s5, 0],
  ];
  const sprintMeta = [];
  for (const [name, s, e, state, tasks, carry] of sprintDefs) {
    const sprint = await call(alex, 'POST', `/projects/${p.id}/sprints`,
      { name, startDate: iso(daysFromNow(s)), endDate: iso(daysFromNow(e)), velocityTarget: 24 });
    for (const t of tasks) await call(alex, 'POST', `/sprints/${sprint.id}/tasks/${t.id}`);
    sprintMeta.push({ id: sprint.id, state });
    if (state === 'planned') continue;
    await call(alex, 'POST', `/sprints/${sprint.id}/start`);
    if (state === 'closed') {
      for (const [i, t] of tasks.entries()) {
        await moveTask(t, i < tasks.length - carry ? ['ToDo', 'InProgress', 'InReview', 'Done'] : ['ToDo', 'InProgress']);
      }
      await call(alex, 'POST', `/sprints/${sprint.id}/close`, { moveCarryoversToBacklog: false });
    } else {
      const plan = [
        ['ToDo', 'InProgress', 'InReview', 'Done'], ['ToDo', 'InProgress', 'InReview', 'Done'],
        ['ToDo', 'InProgress', 'InReview', 'Done'], ['ToDo', 'InProgress', 'InReview'],
        ['ToDo', 'InProgress'], ['ToDo', 'InProgress', ['Blocked', 'Waiting on Stripe account approval']],
        ['ToDo'], ['ToDo', 'InProgress'],
      ];
      for (const [i, t] of tasks.entries()) await moveTask(t, plan[i % plan.length]);
    }
  }

  // A few backlog items in ToDo, one won't-do.
  const backlog = allTasks.filter((t) => !Object.values(pool).flat().includes(t));
  for (const [i, t] of backlog.entries()) {
    if (i % 3 === 0) await moveTask(t, ['ToDo']);
  }
  if (backlog[1]) await moveTask(backlog[1], [['WontDo', 'Descoped from v2, revisit in v2.1']]);

  // Conversation + checklist progress on the in-flight tasks.
  const comments = [
    [PEOPLE.priya, 'Can we make sure this handles the token-expired case? Saw it flake on Android.'],
    [PEOPLE.marcus, 'Good catch, adding a retry and a test for it now.'],
    [PEOPLE.sofia, 'Design is signed off: Figma frames are linked in the description.'],
    [PEOPLE.alex, 'This is on the critical path for the beta, ping me if it slips.'],
  ];
  for (const [i, t] of pool.s4.slice(0, 5).entries()) {
    await call(comments[i % 4][0], 'POST', `/tasks/${t.id}/comments`, { bodyMd: comments[i % 4][1] });
    await call(comments[(i + 1) % 4][0], 'POST', `/tasks/${t.id}/comments`, { bodyMd: comments[(i + 1) % 4][1] });
    const subs = await call(alex, 'GET', `/tasks/${t.id}/subtasks`);
    for (const s of (subs ?? []).slice(0, i % 3 + 1)) {
      await call(alex, 'PATCH', `/subtasks/${s.id}`, { completed: true }, { allowFail: true });
    }
    await call(t.assignee, 'POST', `/tasks/${t.id}/time-logs`, { minutes: 90 + i * 30, comment: 'Implementation', loggedAt: iso(daysFromNow(-i)) }, { allowFail: true });
  }
  await call(alex, 'POST', `/tasks/${pool.s4[5].id}/dependencies`, { dependsOnTaskId: pool.s4[4].id }, { allowFail: true });

  return { project: p, sprints: sprintMeta };
}

async function moveTask(t, steps) {
  for (const step of steps) {
    const [to, reason] = Array.isArray(step) ? step : [step, null];
    await call(t.assignee ?? PEOPLE.alex, 'PATCH', `/tasks/${t.id}/status`, { to, reason });
  }
}

// ---------------------------------------------------------------- 3. sales

async function seedSales(org) {
  console.log('Sales project…');
  const { marcus } = PEOPLE;
  const p = await createProject(org, 'Q4 Enterprise Pipeline', 'Sales',
    [['marcus', 'PM'], ['priya', 'Contributor'], ['sofia', 'Contributor'], ['jordan', 'Viewer']], 42);

  const stages = await call(marcus, 'GET', `/projects/${p.id}/deal-stages`);
  const open = stages.filter((s) => !s.isTerminalWon && !s.isTerminalLost);
  const won = stages.find((s) => s.isTerminalWon);
  const lost = stages.find((s) => s.isTerminalLost);

  const accounts = [
    ['Globex Industries', 'globex.example', 'Manufacturing'],
    ['Initech', 'initech.example', 'Software'],
    ['Umbrella Health', 'umbrella.example', 'Healthcare'],
    ['Stark Logistics', 'starklog.example', 'Logistics'],
    ['Wayne Retail Group', 'wayneretail.example', 'Retail'],
    ['Hooli Finance', 'hoolifin.example', 'Financial services'],
    ['Soylent Foods', 'soylent.example', 'Food & beverage'],
    ['Vandelay Imports', 'vandelay.example', 'Wholesale'],
  ];
  const owners = ['marcus', 'priya', 'sofia', 'marcus'];
  const deals = [];
  for (const [i, [name, domain, industry]] of accounts.entries()) {
    const owner = PEOPLE[pick(owners, i)];
    const acct = await call(marcus, 'POST', `/projects/${p.id}/accounts`,
      { name, domain, industry, ownerId: owner.id, notes: `Key contact met at the ${industry} summit.` });
    const count = i % 3 === 0 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const value = [18000, 42000, 96000, 12500, 64000, 150000, 27000, 8800, 55000, 33000, 71000][(i + k * 3) % 11];
      const deal = await call(marcus, 'POST', `/projects/${p.id}/deals`, {
        accountId: acct.id, name: `${name.split(' ')[0]} ${k ? 'expansion' : 'platform license'}`,
        value, currency: 'USD', stageId: open[0].id, expectedClose: iso(daysFromNow(10 + ((i * 7 + k * 11) % 50))), ownerId: owner.id,
      });
      deals.push({ ...deal, owner });
    }
  }
  // Spread deals across the funnel; some closed won/lost.
  const targets = [open[1], open[2], open[3], won, open[1], lost, open[2], won, open[4] ?? open[3], open[0], open[3], won];
  for (const [i, d] of deals.entries()) {
    const to = targets[i % targets.length];
    if (!to) continue;
    const path = open.slice(1, Math.max(1, open.indexOf(to) + 1));
    for (const s of (to === won || to === lost) ? open.slice(1) : path) {
      await call(marcus, 'POST', `/deals/${d.id}/change-stage`, { toStageId: s.id }, { allowFail: true });
    }
    if (to === won || to === lost) {
      await call(marcus, 'POST', `/deals/${d.id}/change-stage`,
        { toStageId: to.id, reason: to === lost ? 'Went with an incumbent vendor' : 'Signed annual contract' }, { allowFail: true });
    }
    const acts = [['Call', 'Discovery call: pain points around reporting'], ['Email', 'Sent pricing proposal'], ['Meeting', 'Demo with the ops team']];
    for (const [type, summary] of acts.slice(0, (i % 3) + 1)) {
      await call(d.owner, 'POST', `/deals/${d.id}/activities`, { type, summary, occurredAt: iso(daysFromNow(-(i % 9) - 1)) });
    }
  }

  const leads = [
    ['Dana Whitfield', 'dana@pied-piper.example', 'Website'], ['Omar Haddad', 'omar@cyberdyne.example', 'Referral'],
    ['Lena Novak', 'lena@massive.example', 'Webinar'], ['Tom Becker', 'tom@oscorp.example', 'Trade show'],
    ['Aiko Tanaka', 'aiko@tyrell.example', 'Outbound'], ['Raj Patel', 'raj@aperture.example', 'Website'],
  ];
  const leadStatus = ['New', 'Working', 'Qualified', 'New', 'Disqualified', 'Working'];
  for (const [i, [name, email, source]] of leads.entries()) {
    const lead = await call(marcus, 'POST', `/projects/${p.id}/leads`,
      { name, email, phone: `+1 555 01${10 + i}`, source, ownerId: PEOPLE[pick(owners, i)].id });
    if (leadStatus[i] !== 'New') await call(marcus, 'PATCH', `/leads/${lead.id}`, { status: leadStatus[i] }, { allowFail: true });
  }
  return p;
}

// ---------------------------------------------------------------- 4. support

async function seedSupport(org) {
  console.log('Support project…');
  const { alex, sofia, priya } = PEOPLE;
  const p = await createProject(org, 'Customer Support', 'Support',
    [['priya', 'TeamLead'], ['sofia', 'Contributor'], ['marcus', 'Contributor']], null);

  let queues = await call(alex, 'GET', `/projects/${p.id}/queues`);
  if (!queues?.length) {
    queues = [
      await call(alex, 'POST', `/projects/${p.id}/queues`, { name: 'General', slaMinutes: 480, defaultAssigneeId: sofia.id }),
      await call(alex, 'POST', `/projects/${p.id}/queues`, { name: 'Billing', slaMinutes: 240, defaultAssigneeId: priya.id }),
      await call(alex, 'POST', `/projects/${p.id}/queues`, { name: 'Technical', slaMinutes: 120, defaultAssigneeId: sofia.id }),
    ];
  }

  const customers = [];
  const cs = [
    ['Hannah Brooks', 'hannah@globex.example', 'Globex Industries', 'Enterprise'],
    ['Leo Martins', 'leo@initech.example', 'Initech', 'Pro'],
    ['Grace Okafor', 'grace@umbrella.example', 'Umbrella Health', 'Enterprise'],
    ['Ben Carter', 'ben@hooli.example', 'Hooli Finance', 'Pro'],
    ['Mia Rossi', 'mia@soylent.example', 'Soylent Foods', 'Free'],
    ['Noah Schmidt', 'noah@vandelay.example', 'Vandelay Imports', 'Pro'],
  ];
  for (const [name, email, company, tier] of cs) {
    customers.push(await call(alex, 'POST', `/projects/${p.id}/customers`, { name, email, company, tier }));
  }

  const tickets = [
    ['Cannot log in after password reset', 'Urgent', ['Open', 'Resolved']],
    ['Invoice shows the wrong VAT number', 'High', ['Open', 'Pending']],
    ['How do I export my data to CSV?', 'Low', ['Open', 'Resolved', 'Closed']],
    ['App crashes when uploading a photo', 'High', ['Open']],
    ['Request: dark mode for the dashboard', 'Low', []],
    ['Charged twice for November', 'Urgent', ['Open']],
    ['SSO setup with Okta fails', 'High', ['Open', 'Pending']],
    ['Notifications arrive hours late', 'Medium', ['Open', 'Resolved']],
    ['Add a second admin to our account', 'Medium', ['Open', 'Resolved', 'Closed']],
    ['API rate limit too low for our sync', 'Medium', []],
    ['Report page loads very slowly', 'High', ['Open']],
    ['Typo in the welcome email', 'Low', ['Open', 'Resolved', 'Closed', 'Reopened']],
  ];
  for (const [i, [subject, priority, path]] of tickets.entries()) {
    const assignee = [sofia, priya, PEOPLE.marcus][i % 3];
    const t = await call(alex, 'POST', `/projects/${p.id}/tickets`, {
      customerId: customers[i % customers.length].id, queueId: queues[i % queues.length].id,
      subject, bodyMd: `Hi team,\n\n${subject}. Can you help?\n\nThanks`, priority, assigneeId: i === 4 ? null : assignee.id,
    });
    if (path.length) {
      await call(assignee, 'POST', `/tickets/${t.id}/replies`, { bodyMd: 'Thanks for reaching out! Looking into this now.', isInternal: false });
      if (i % 2 === 0) await call(assignee, 'POST', `/tickets/${t.id}/replies`, { bodyMd: 'Reproduced on staging, linked to the eng ticket.', isInternal: true });
    }
    for (const to of path) await call(assignee, 'POST', `/tickets/${t.id}/status`, { to }, { allowFail: true });
  }
  return p;
}

// ---------------------------------------------------------------- 5. marketing

async function seedMarketing(org) {
  console.log('Marketing project…');
  const { alex, sofia, marcus } = PEOPLE;
  const p = await createProject(org, 'v2 Launch Campaign', 'Marketing',
    [['sofia', 'TeamLead'], ['marcus', 'Contributor'], ['jordan', 'Viewer']], 48);

  const campaigns = [
    { name: 'v2 Launch: Email nurture', channel: 'Email', start: -14, end: 30, budget: 4000, owner: sofia, status: 'Active',
      assets: [['Email', 'Teaser: something big is coming', -10, 'Published'], ['Email', 'Launch day announcement', 6, 'Approved'], ['Email', 'Feature deep-dive: offline mode', 13, 'Draft'], ['Email', 'Customer story: Globex', 20, 'Review']] },
    { name: 'v2 Launch: Social', channel: 'Social', start: -7, end: 40, budget: 6500, owner: marcus, status: 'Active',
      assets: [['SocialPost', 'Countdown post #1', -5, 'Published'], ['SocialPost', 'Countdown post #2', -2, 'Published'], ['Video', '30s product teaser', 4, 'Review'], ['SocialPost', 'Launch thread', 6, 'Approved'], ['Image', 'Feature carousel', 9, 'Draft']] },
    { name: 'Content: Engineering blog', channel: 'Blog', start: -30, end: 60, budget: 1500, owner: sofia, status: 'Active',
      assets: [['BlogPost', 'How we built offline sync', -18, 'Published'], ['BlogPost', 'Cutting cold start by 40%', 3, 'Review'], ['BlogPost', 'Payments without the pain', 17, 'Draft']] },
    { name: 'Paid search: Q1', channel: 'Paid', start: 10, end: 70, budget: 12000, owner: marcus, status: 'Planning',
      assets: [['Ad', 'Search ad set: project management', 12, 'Draft'], ['LandingPage', 'v2 landing page', 8, 'Review']] },
  ];
  for (const c of campaigns) {
    const camp = await call(alex, 'POST', `/projects/${p.id}/campaigns`, {
      name: c.name, channel: c.channel, startDate: iso(daysFromNow(c.start)), endDate: iso(daysFromNow(c.end)),
      goalMd: `Drive sign-ups for the v2 launch via ${c.channel.toLowerCase()}.`, budgetAmount: c.budget, budgetCurrency: 'USD', ownerId: c.owner.id,
    });
    if (c.status !== 'Planning') await call(alex, 'PATCH', `/campaigns/${camp.id}`, { status: c.status }, { allowFail: true });
    for (const [type, title, day, status] of c.assets) {
      const a = await call(c.owner, 'POST', `/campaigns/${camp.id}/assets`, {
        type, title, publishDate: iso(daysFromNow(day)), ownerId: c.owner.id, bodyMd: `Draft copy for **${title}**.`,
      });
      const flow = ['Review', 'Approved', 'Published'];
      for (const s of flow.slice(0, flow.indexOf(status) + 1)) {
        await call(alex, 'POST', `/assets/${a.id}/status`, { to: s }, { allowFail: true });
      }
      await call(c.owner, 'POST', `/campaigns/${camp.id}/tasks`,
        { assetId: a.id, title: `Final review: ${title}`, assigneeId: (c.owner === sofia ? marcus : sofia).id, dueDate: iso(daysFromNow(day - 2)) }, { allowFail: true });
    }
  }
  return p;
}

// ---------------------------------------------------------------- 6. operations

async function seedOperations(org) {
  console.log('Operations project…');
  const { alex, priya, marcus } = PEOPLE;
  const p = await createProject(org, 'IT Operations', 'Operations',
    [['priya', 'TeamLead'], ['marcus', 'Contributor']], null);

  const flows = [
    ['Daily backup verification', 'Confirm last night\'s backups completed and are restorable.', 'FREQ=DAILY', priya,
      ['Check backup job status', 'Restore a random file to staging', 'Log result in the ops channel']],
    ['Weekly security patching', 'Apply OS and dependency patches to all servers.', 'FREQ=WEEKLY', marcus,
      ['Review CVE feed', 'Patch staging', 'Smoke test staging', 'Patch production', 'Update the patch log']],
    ['New hire laptop setup', 'Provision a laptop for a new starter.', null, priya,
      ['Enroll in MDM', 'Install standard apps', 'Create accounts (email, Slack, GitHub)', 'Hand over + security briefing']],
    ['Monthly access review', 'Review who has admin access to production systems.', 'FREQ=MONTHLY', alex,
      ['Export admin list', 'Confirm with team leads', 'Revoke stale access']],
  ];
  for (const [name, description, rule, owner, items] of flows) {
    const wf = await call(alex, 'POST', `/projects/${p.id}/workflows`, {
      name, description, recurrenceRule: rule, ownerId: owner.id,
      template: items.map((title, i) => ({ title, order: i, sequential: false })),
    });
    // Work the first upcoming run so the page shows progress.
    const detail = await call(owner, 'GET', `/workflows/${wf.id}`, undefined, { allowFail: true });
    const run = detail?.runs?.[0] ?? detail?.upcomingRuns?.[0];
    if (run) {
      await call(owner, 'POST', `/runs/${run.id}/start`, undefined, { allowFail: true });
      const runDetail = await call(owner, 'GET', `/runs/${run.id}`, undefined, { allowFail: true });
      for (const item of (runDetail?.items ?? []).slice(0, 2)) {
        await call(owner, 'POST', `/checklist-items/${item.id}/toggle`, { completed: true }, { allowFail: true });
      }
    }
  }
  return p;
}

// ---------------------------------------------------------------- 7. backdate history

function backdate(engProjectId, supportProjectId, salesProjectId, opsProjectId) {
  console.log('Backdating history…');
  const eng = sqlStr(engProjectId);
  psql(`
    -- Closed + active sprints: actual start / close at their planned dates.
    UPDATE sprints SET "ActualStartDate" = "StartDate", "CreatedAt" = "StartDate" - interval '2 days'
      WHERE "ProjectId" = ${eng} AND "ActualStartDate" IS NOT NULL;
    UPDATE sprints SET "ClosedAt" = "EndDate" WHERE "ProjectId" = ${eng} AND "ClosedAt" IS NOT NULL;

    -- Tasks were created before the work started.
    UPDATE tasks t SET "CreatedAt" = LEAST(t."CreatedAt", COALESCE(s."StartDate", now()) - interval '5 days')
      FROM sprints s WHERE t."SprintId" = s."Id" AND t."ProjectId" = ${eng};
    UPDATE tasks SET "CreatedAt" = now() - interval '60 days' WHERE "ProjectId" = ${eng} AND "SprintId" IS NULL;

    -- Spread each task's status changes across its sprint window, in order.
    WITH ranked AS (
      SELECT c."Id", s."StartDate" AS st,
             LEAST(s."EndDate", now()) AS en,
             row_number() OVER (PARTITION BY c."TaskId" ORDER BY c."CreatedAt") AS rn,
             count(*)     OVER (PARTITION BY c."TaskId") AS cnt,
             abs(hashtext(c."TaskId"::text)) % 1000 / 1000.0 AS jitter
      FROM task_status_changes c
      JOIN tasks t ON t."Id" = c."TaskId"
      JOIN sprints s ON s."Id" = t."SprintId"
      WHERE t."ProjectId" = ${eng} AND s."ActualStartDate" IS NOT NULL
    )
    UPDATE task_status_changes c
       SET "CreatedAt" = r.st + (r.en - r.st) * LEAST(0.97, (0.15 + 0.6 * r.jitter) * r.rn / r.cnt + 0.05 * r.rn)
      FROM ranked r WHERE r."Id" = c."Id";

    -- Support: resolved tickets were opened over the last ~4 weeks; open
    -- ones only a few hours ago, so just a couple are past their SLA.
    WITH shift AS (
      SELECT "Id", CASE WHEN "ResolvedAt" IS NOT NULL
                        THEN (1 + abs(hashtext("Id"::text)) % 26) * interval '1 day'
                        ELSE (abs(hashtext("Id"::text)) % 4) * interval '2 hours' END AS d
      FROM tickets WHERE "ProjectId" = ${sqlStr(supportProjectId)}
    )
    UPDATE tickets t SET
        "OpenedAt" = t."OpenedAt" - s.d,
        "SlaDueAt" = t."SlaDueAt" - s.d,
        "FirstResponseAt" = t."FirstResponseAt" - s.d + interval '25 minutes',
        "ResolvedAt" = t."ResolvedAt" - s.d + interval '5 hours',
        "ClosedAt" = t."ClosedAt" - s.d + interval '1 day'
      FROM shift s WHERE s."Id" = t."Id";

    -- Sales: deals created over the last ~2 months, closes in the last month.
    UPDATE deals SET
        "CreatedAt" = "CreatedAt" - (20 + abs(hashtext("Id"::text)) % 40 || ' days')::interval,
        "ClosedAt" = "ClosedAt" - (abs(hashtext("Id"::text)) % 25 || ' days')::interval
      WHERE "ProjectId" = ${sqlStr(salesProjectId)};

    -- Operations: past runs for each recurring workflow (mostly done, a few
    -- late / skipped / missed) so the completion + on-time stats have data.
    WITH past AS (
      SELECT w."Id" AS wid, w."OwnerId" AS owner, w."TemplateJson" AS tpl,
             now()::date + time '09:00' - (g * CASE
               WHEN w."RecurrenceRule" ILIKE '%DAILY%' THEN interval '1 day'
               WHEN w."RecurrenceRule" ILIKE '%WEEKLY%' THEN interval '7 days'
               ELSE interval '1 month' END) AS sched,
             abs(hashtext(w."Id"::text || g::text)) % 100 AS roll
      FROM workflows w
      CROSS JOIN generate_series(1, 20) g
      WHERE w."ProjectId" = ${sqlStr(opsProjectId)} AND w."RecurrenceRule" IS NOT NULL
        AND g <= CASE WHEN w."RecurrenceRule" ILIKE '%DAILY%' THEN 20
                      WHEN w."RecurrenceRule" ILIKE '%WEEKLY%' THEN 4 ELSE 2 END
    ), ins AS (
      INSERT INTO workflow_runs ("Id", "WorkflowId", "ScheduledFor", "StartedAt", "CompletedAt", "Status", "SkippedReason", "OwnerId", "CreatedAt")
      SELECT gen_random_uuid(), wid, sched,
             CASE WHEN roll < 85 THEN sched + interval '1 hour' END,
             CASE WHEN roll < 70 THEN sched + interval '3 hours'
                  WHEN roll < 80 THEN sched + interval '2 days' END,
             CASE WHEN roll < 80 THEN 'Completed' WHEN roll < 88 THEN 'Skipped'
                  WHEN roll < 92 THEN 'InProgress' ELSE 'Pending' END,
             CASE WHEN roll >= 80 AND roll < 88 THEN 'Public holiday' END,
             owner, sched - interval '7 days'
      FROM past
      RETURNING "Id", "WorkflowId", "Status", "CompletedAt"
    )
    INSERT INTO checklist_items ("Id", "RunId", "Title", "Completed", "CompletedBy", "CompletedAt", "Order", "Sequential")
    SELECT gen_random_uuid(), ins."Id", item->>'title', ins."Status" = 'Completed',
           CASE WHEN ins."Status" = 'Completed' THEN w."OwnerId" END, ins."CompletedAt",
           (item->>'order')::int, COALESCE((item->>'sequential')::boolean, false)
    FROM ins JOIN workflows w ON w."Id" = ins."WorkflowId"
    CROSS JOIN jsonb_array_elements(w."TemplateJson") item;
  `);
}

// ---------------------------------------------------------------- main

if (process.argv.includes('--reset')) {
  console.log('Wiping every table (local DB)…');
  psql(`DO $$ DECLARE r record; BEGIN
          FOR r IN SELECT tablename FROM pg_tables
                   WHERE schemaname = 'public' AND tablename <> '__EFMigrationsHistory' LOOP
            EXECUTE 'TRUNCATE TABLE ' || quote_ident(r.tablename) || ' CASCADE';
          END LOOP; END $$;`);
}

const existing = psql('SELECT count(*) FROM users');
if (existing !== '0') {
  console.error(`Refusing to seed: the database already has ${existing} user(s). Re-run with --reset to wipe it first.`);
  process.exit(1);
}

const started = Date.now();
const org = await seedPeople();
const eng = await seedEngineering(org);
const sales = await seedSales(org);
const support = await seedSupport(org);
await seedMarketing(org);
const ops = await seedOperations(org);
try {
  backdate(eng.project.id, support.id, sales.id, ops.id);
} catch (err) {
  console.warn('  ! backdating skipped:', err.message.split('\n')[0]);
}

console.log(`\nDone in ${Math.round((Date.now() - started) / 1000)}s (${requestCount} API calls). Org: /${org.slug}/home`);
console.log(`Password for every account: ${PASSWORD}`);
for (const p of Object.values(PEOPLE)) console.log(`  ${p.email.padEnd(20)} ${p.fullName.padEnd(14)} ${p.orgRole}`);
