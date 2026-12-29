/**
 * The four demo courses. Notes and quizzes are written for this project; videos are public YouTube
 * lessons, played from YouTube with their channel shown. Minutes are the real length of each video.
 */
export type Choice = { q: string; options: string[]; correct: number };
export type LessonSeed =
  | { title: string; minutes: number; body: string }
  | { title: string; minutes: number; video: string }
  | { title: string; minutes: number; quiz: Choice[] };
export type CourseSeed = {
  title: string;
  slug: string;
  category: string;
  difficulty: string;
  weeks: number;
  cover: string;
  about: string;
  /** Rupees: price now, and the price it is marked down from. */
  price: [number, number];
  modules: { title: string; about: string; lessons: LessonSeed[] }[];
};

const code = (text: string) =>
  `<pre><code>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</code></pre>`;

export const COURSES: CourseSeed[] = [
  {
    title: "Full Stack Web Development",
    slug: "full-stack-web-development",
    category: "Development",
    difficulty: "Beginner",
    weeks: 12,
    cover: "full-stack.webp",
    about: "Build a working web app, from the first HTML page to React screens and an API with a database behind it.",
    price: [4999, 7999],
    modules: [
      {
        title: "HTML and CSS",
        about: "Structure a page, then lay it out.",
        lessons: [
          {
            title: "A page that makes sense without CSS",
            minutes: 12,
            body: `<h2>Start with meaning</h2><p>Use the element that says what a thing is: <code>nav</code> for the menu, <code>main</code> for the content, <code>button</code> for an action. Screen readers and search engines read the same structure you do.</p>${code('<main>\n  <h1>Courses</h1>\n  <article>\n    <h2>SQL basics</h2>\n    <a href="/sql">Open course</a>\n  </article>\n</main>')}<p><strong>Try it:</strong> turn off the styles in your browser. The page should still read in the right order.</p>`,
          },
          { title: "Flexbox: line things up", minutes: 34, video: "u044iM9xsWU" },
          { title: "Grid: rows and columns", minutes: 37, video: "rg7Fvvl3taU" },
          {
            title: "HTML and CSS quiz",
            minutes: 8,
            quiz: [
              { q: "Which property lines items up along the main axis?", options: ["align-items", "justify-content", "flex-wrap", "order"], correct: 1 },
              { q: "Which layout is made for rows and columns together?", options: ["Grid", "Float", "Inline", "Flexbox"], correct: 0 },
              { q: "Which element holds the main content of a page?", options: ["section", "div", "main", "body"], correct: 2 },
              { q: "What adds space between flex items?", options: ["margin-auto", "spacing", "gutter", "gap"], correct: 3 },
              { q: "Which tag names a form field?", options: ["label", "title", "legend", "span"], correct: 0 },
            ],
          },
        ],
      },
      {
        title: "JavaScript",
        about: "Values, functions and waiting for things.",
        lessons: [
          { title: "JavaScript from the start", minutes: 48, video: "W6NZfCO5SIk" },
          {
            title: "const, let and small functions",
            minutes: 14,
            body: `<h2>Say what will not change</h2><p>Use <code>const</code> unless the value really is reassigned. A reader then knows which names to watch.</p>${code("const prices = [499, 1299, 899];\nconst total = prices.reduce((sum, price) => sum + price, 0);")}<p>Keep a function to one job and name it after the result: <code>totalPrice</code>, not <code>process</code>.</p>`,
          },
          { title: "Promises, async and await", minutes: 12, video: "vn3tm0quoqE" },
          {
            title: "JavaScript quiz",
            minutes: 8,
            quiz: [
              { q: "Which keyword makes a name that cannot be reassigned?", options: ["var", "let", "const", "static"], correct: 2 },
              { q: "What does an async function always return?", options: ["A promise", "An array", "undefined", "A string"], correct: 0 },
              { q: "Which array method adds everything up into one value?", options: ["map", "filter", "forEach", "reduce"], correct: 3 },
              { q: "fetch gets a 404 page. What happens to its promise?", options: ["It is rejected", "It resolves with ok set to false", "It never settles", "It throws at once"], correct: 1 },
            ],
          },
        ],
      },
      {
        title: "React",
        about: "Build the screen from small parts.",
        lessons: [
          { title: "React in 100 seconds", minutes: 2, video: "Tn6-PIqc4UM" },
          {
            title: "State, props and one source of truth",
            minutes: 22,
            body: `<h2>Keep each fact in one place</h2><p>State lives in the closest component that everyone using it shares. Anything you can work out from state should not be stored again.</p>${code("const [items, setItems] = useState([]);\nconst total = items.reduce((sum, item) => sum + item.price, 0);")}<p>Here <code>total</code> can never disagree with <code>items</code>.</p>`,
          },
          { title: "Build a first React app", minutes: 80, video: "SqcY0GlETPk" },
        ],
      },
      {
        title: "API and database",
        about: "Save the data and send it back.",
        lessons: [
          { title: "Build a REST API", minutes: 11, video: "-MTSQjw5DrM" },
          {
            title: "An Express route with checks",
            minutes: 24,
            body: `<h2>Never trust the request</h2><p>Check the input first, then do the work, then answer with the right status code.</p>${code('app.post("/api/courses", (req, res) => {\n  const title = String(req.body.title ?? "").trim();\n  if (!title) return res.status(400).json({ message: "A title is required" });\n  res.status(201).json(createCourse(title));\n});')}`,
          },
          { title: "SQL in 100 seconds", minutes: 2, video: "zsjvFFKOm3c" },
          { title: "Git in 100 seconds", minutes: 2, video: "hwP7WQkmECE" },
        ],
      },
    ],
  },
  {
    title: "Data Analyst",
    slug: "data-analyst",
    category: "Data",
    difficulty: "Beginner",
    weeks: 10,
    cover: "python.webp",
    about: "Go from a messy sheet to a clear answer with Excel, SQL, statistics and Python.",
    price: [2999, 4999],
    modules: [
      {
        title: "Excel first",
        about: "Clean a sheet and build a dashboard.",
        lessons: [
          {
            title: "Write the question before opening the file",
            minutes: 10,
            body: "<h2>One question, one number</h2><p>\"Look at the sales data\" is not a question. \"Which three cities lost the most orders since June?\" is. It tells you which columns you need, what period to take and when you are finished.</p><p>Write down three things before you start: who asked, what they will decide with the answer, and what number would change their mind.</p>",
          },
          { title: "A full project in Excel", minutes: 41, video: "opJgMj1IUrc" },
        ],
      },
      {
        title: "SQL",
        about: "Ask a database for exactly what you need.",
        lessons: [
          { title: "SQL from the start", minutes: 190, video: "7S_tz1z_5bA" },
          {
            title: "Group, count and compare",
            minutes: 20,
            body: `<h2>One row for each group</h2><p><code>GROUP BY</code> makes one row per group. <code>WHERE</code> removes rows before grouping, <code>HAVING</code> removes groups after it.</p>${code("SELECT city, COUNT(*) AS orders, SUM(amount) AS total\nFROM sales\nWHERE ordered_on >= '2026-04-01'\nGROUP BY city\nHAVING COUNT(*) >= 10\nORDER BY total DESC;")}<p><strong>Watch out:</strong> <code>COUNT(column)</code> skips empty values, <code>COUNT(*)</code> does not.</p>`,
          },
          {
            title: "SQL quiz",
            minutes: 8,
            quiz: [
              { q: "Which clause filters groups after GROUP BY?", options: ["WHERE", "HAVING", "ORDER BY", "LIMIT"], correct: 1 },
              { q: "Which join keeps every row of the left table?", options: ["INNER JOIN", "CROSS JOIN", "LEFT JOIN", "SELF JOIN"], correct: 2 },
              { q: "What does COUNT(phone) leave out?", options: ["Rows where phone is NULL", "Repeated phones", "The first row", "Nothing"], correct: 0 },
              { q: "Which one sorts the largest total first?", options: ["GROUP BY total", "ORDER BY total", "SORT total", "ORDER BY total DESC"], correct: 3 },
            ],
          },
        ],
      },
      {
        title: "Statistics you will use",
        about: "Know what a number can and cannot say.",
        lessons: [
          { title: "Histograms", minutes: 4, video: "qBigTkBLU6g" },
          { title: "Mean, variance and standard deviation", minutes: 14, video: "SzZ6GpcfoQY" },
          { title: "What a p-value tells you", minutes: 11, video: "vemZtEM63GY" },
          {
            title: "Statistics quiz",
            minutes: 6,
            quiz: [
              { q: "One very large salary is added to a list. Which moves the most?", options: ["Median", "Mode", "Mean", "Count"], correct: 2 },
              { q: "What does standard deviation describe?", options: ["The middle value", "How spread out values are", "The largest value", "The number of rows"], correct: 1 },
              { q: "What does a histogram show?", options: ["How often values fall in each range", "Change over time", "Parts of a whole", "Two columns against each other"], correct: 0 },
              { q: "The p-value is 0.60. What can you say?", options: ["The effect is proven", "The effect is large", "The data is wrong", "There is no good evidence of a difference"], correct: 3 },
            ],
          },
        ],
      },
      {
        title: "Python for analysis",
        about: "Load, group and draw.",
        lessons: [
          { title: "Pandas: load the data", minutes: 23, video: "ZyhVh-qRZPA" },
          { title: "Pandas: group and aggregate", minutes: 49, video: "txMdrV1Ut64" },
          { title: "Matplotlib: your first plots", minutes: 35, video: "UO98lJQ3QGI" },
          {
            title: "Bars to compare, lines for time",
            minutes: 16,
            body: `<h2>Start from the question</h2><p>"Which city sold most?" is a comparison, so use bars and sort them. "Are sales growing?" is about time, so use a line.</p>${code('monthly = sales.resample("MS", on="date")["amount"].sum()\nmonthly.plot(title="Sales by month")')}<p>Put the answer in the title: "Pune passed Nagpur in August" says more than "Sales by city".</p>`,
          },
        ],
      },
    ],
  },
  {
    title: "System Design",
    slug: "system-design",
    category: "Architecture",
    difficulty: "Advanced",
    weeks: 8,
    cover: "cloud.webp",
    about: "Plan a system that keeps working when ten users become ten lakh, and explain your choices in an interview.",
    price: [3999, 5999],
    modules: [
      {
        title: "Where to start",
        about: "Requirements and rough numbers.",
        lessons: [
          { title: "What system design is for", minutes: 2, video: "quLrc3PbuIw" },
          { title: "A first distributed system", minutes: 9, video: "SqcXvc3ZmRU" },
          {
            title: "Work out the load first",
            minutes: 18,
            body: `<h2>Rough numbers are enough</h2><p>Say 10 lakh people use the app every day and each one opens 20 pages.</p>${code("10,00,000 users x 20 pages = 2,00,00,000 requests a day\n2,00,00,000 / 86,400 seconds = about 230 requests a second\nBusy hour, 3 times the average = about 700 a second")}<p>700 requests a second is a few servers, not a few hundred. Now you know which problems are real and which ones you can leave alone.</p>`,
          },
          { title: "Twenty ideas in ten minutes", minutes: 12, video: "i53Gi_K3o7I" },
        ],
      },
      {
        title: "Spread the work",
        about: "More servers, shared fairly.",
        lessons: [
          { title: "Bigger machine or more machines", minutes: 8, video: "xpDnVSmNFX0" },
          { title: "Load balancing", minutes: 14, video: "K0Ta65OqQkY" },
          { title: "Consistent hashing", minutes: 11, video: "zaRkONvyGr8" },
          {
            title: "Scaling quiz",
            minutes: 8,
            quiz: [
              { q: "Adding more servers of the same size is called", options: ["Vertical scaling", "Horizontal scaling", "Sharding", "Caching"], correct: 1 },
              { q: "What does a load balancer do?", options: ["Stores sessions", "Makes backups", "Shares requests between servers", "Compresses images"], correct: 2 },
              { q: "Why use consistent hashing?", options: ["Few keys move when a server is added", "It encrypts keys", "It sorts the data", "It removes duplicates"], correct: 0 },
              { q: "What must be true before any server can take any request?", options: ["Servers share a disk", "Every server has its own users", "Requests are small", "Session data is kept outside the server"], correct: 3 },
            ],
          },
        ],
      },
      {
        title: "Store the data",
        about: "Pick a database, then split it only when you must.",
        lessons: [
          { title: "Seven kinds of database", minutes: 10, video: "W2Z7fbCLSTw" },
          {
            title: "Cache what is read often",
            minutes: 16,
            body: `<h2>Look in the cache, then in the database</h2><p>A course page is read thousands of times and changed once a week, so keep a copy in memory.</p>${code('let course = await cache.get("course:12");\nif (!course) {\n  course = await db.findCourse(12);\n  await cache.set("course:12", course, { seconds: 300 });\n}')}<p>The hard part is the old copy. Either let it expire after a short time, or delete it when the course is saved.</p>`,
          },
          { title: "Database sharding", minutes: 9, video: "5faMjKuB9bc" },
          { title: "The CAP theorem", minutes: 6, video: "BHqjEjzAicA" },
        ],
      },
      {
        title: "Work in the background",
        about: "Answer fast, finish later.",
        lessons: [
          { title: "Message queues", minutes: 10, video: "oUJbuFMyBDk" },
          {
            title: "Retry without doing it twice",
            minutes: 15,
            body: "<h2>Give every job a key</h2><p>A payment message can arrive twice: the first answer was lost, so the sender tried again. Save the payment id with the order and check it first. If it is already there, answer \"done\" and stop.</p><p>This is called idempotency. With it, retrying is always safe, so you can retry whenever you are not sure.</p>",
          },
          {
            title: "Data and queues quiz",
            minutes: 8,
            quiz: [
              { q: "During a network split, a CP system gives up", options: ["Consistency", "Storage", "Speed", "Availability"], correct: 3 },
              { q: "What suits a message queue best?", options: ["Sending 10,000 emails", "Checking a password", "Showing a menu", "Reading one row"], correct: 0 },
              { q: "The same payment message arrives twice. You should", options: ["Charge twice", "Check its id and skip the second", "Delete both", "Restart the server"], correct: 1 },
              { q: "Splitting one table across several databases by key is called", options: ["Caching", "Indexing", "Sharding", "Mirroring"], correct: 2 },
            ],
          },
        ],
      },
    ],
  },
  {
    title: "Generative AI",
    slug: "generative-ai",
    category: "AI",
    difficulty: "Intermediate",
    weeks: 8,
    cover: "gen-ai.webp",
    about: "Understand how language models work, write prompts that hold up, and build an assistant that answers from your own files.",
    price: [5999, 8999],
    modules: [
      {
        title: "How a language model works",
        about: "From one neuron to a transformer.",
        lessons: [
          { title: "Language models in eight minutes", minutes: 8, video: "LPZh9BOjkQs" },
          { title: "What a neural network is", minutes: 19, video: "aircAruvnKk" },
          { title: "Inside a transformer", minutes: 27, video: "wjZofJX0v4M" },
          { title: "Attention, step by step", minutes: 26, video: "eMlx5fFNoYc" },
          {
            title: "Language model quiz",
            minutes: 8,
            quiz: [
              { q: "What does a language model predict?", options: ["The next token", "The user's mood", "A database row", "The page layout"], correct: 0 },
              { q: "What is a token?", options: ["A password", "A full sentence", "A word or a piece of one", "One neuron"], correct: 2 },
              { q: "What does attention let a word do?", options: ["Skip training", "Use the other words around it", "Become an image", "Load faster"], correct: 1 },
              { q: "Raising the temperature makes answers", options: ["Shorter", "Always correct", "Cheaper", "More varied"], correct: 3 },
            ],
          },
        ],
      },
      {
        title: "Prompts that hold up",
        about: "Say what you want back.",
        lessons: [
          {
            title: "Role, task, data, format",
            minutes: 15,
            body: `<h2>Four parts are enough</h2><p>Tell the model who it is writing for, what to do, what to use and what the answer should look like.</p>${code('You write for students who are new to SQL.\nExplain the error below in two sentences, then show the corrected query.\nIf you are not sure, say so.\n\nError: column "city" must appear in the GROUP BY clause')}<p>Test a prompt on ten real inputs before you trust it. One good answer proves very little.</p>`,
          },
          { title: "Prompt engineering", minutes: 42, video: "_ZvnD73m40o" },
        ],
      },
      {
        title: "Answers from your own files",
        about: "Search first, then write.",
        lessons: [
          { title: "What RAG is", minutes: 7, video: "T-D1OfcDW1M" },
          { title: "Vector databases", minutes: 3, video: "klTvEwg3oJ4" },
          {
            title: "Check the answer against the source",
            minutes: 17,
            body: "<h2>Show where it came from</h2><p>Keep the file name and page with every piece of text you store. When the model answers, show those pages next to it, so a reader can check.</p><p>Then write twenty questions whose answers you know, including three the files do not cover. The right reply to those three is \"I could not find this in your material\".</p>",
          },
          {
            title: "RAG quiz",
            minutes: 6,
            quiz: [
              { q: "What does RAG do before the model writes?", options: ["Trains it again", "Finds matching text in your files", "Translates the question", "Deletes old files"], correct: 1 },
              { q: "What does a vector database compare?", options: ["File sizes", "Dates", "User names", "How close meanings are"], correct: 3 },
              { q: "The files do not hold the answer. The assistant should", options: ["Say it could not find it", "Guess", "Repeat the question", "Stop working"], correct: 0 },
              { q: "Why are long files cut into pieces?", options: ["To hide text", "To save colour", "So only the useful part is sent to the model", "To make them longer"], correct: 2 },
            ],
          },
        ],
      },
      {
        title: "Agents and safe use",
        about: "Let a model use tools, within limits.",
        lessons: [
          { title: "What an AI agent is", minutes: 12, video: "F8NKVhkZZWI" },
          {
            title: "Keep the key on your server",
            minutes: 12,
            body: "<h2>The browser is public</h2><p>Anything sent to the browser can be read, so an API key in frontend code is already leaked. Send the question to your own server, add the key there and pass back only the answer.</p><p>Limit questions per person per day as well. One script in a loop can spend a month's budget in an evening.</p>",
          },
          { title: "One hour with large language models", minutes: 60, video: "zjkBMFhNj_g" },
        ],
      },
    ],
  },
];
