// Credits are measured while a game is being generated: they follow what the AI work really cost, not a flat price per game.
const num = (k, d) => { const v = Number(process.env[k]?.trim()); return v > 0 ? v : d; };
/** How many credits one US dollar of AI use takes. 100 means 1 credit covers one cent, before any margin. */
const perDollar = () => num("CREDITS_PER_DOLLAR", 100);
/** The most one game can take. This many are set aside while it is made, and what is not used comes straight back. */
export const most = () => Math.max(1, Math.floor(num("MAX_CREDITS_PER_GAME", 20)));
export const measure = dollars => Math.min(most(), Math.max(1, Math.ceil(dollars * perDollar() - 1e-9)));
/** While the AI is off there is no bill to measure, so this guesses one from the amount of text at stand-in rates of $5 and $30 per million tokens. */
export const guess = (read, wrote) => { const t = x => JSON.stringify(x).length / 4; return (t(read) + 1100) * 5e-6 + (t(wrote) + 500) * 30e-6; };
