import base from "./playwright.config.js";
export default { ...base, testDir: "/home/user/movie-bowl/e2e", testMatch: /zzSoloFold\.e2e\.js/, reporter: [["line"]],
  use: { ...base.use, launchOptions: { executablePath: "/opt/pw-browsers/chromium" } } };
