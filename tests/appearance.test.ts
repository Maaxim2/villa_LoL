import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { THEME_KEY, THEME_SCRIPT } from "../app/theme-script";

describe("appearance before hydration", () => {
  function boot(saved:string|null, search="", blocked=false) {
    const dataset={theme:"dark"};
    const localStorage = {
      getItem(key:string) {
        if(blocked) throw new Error("storage disabled");
        return key===THEME_KEY ? saved : null;
      },
    };
    runInNewContext(THEME_SCRIPT,{document:{documentElement:{dataset}},localStorage,location:{search},URLSearchParams});
    return dataset.theme;
  }

  it.each(["dark","bright","zaun"])("restores %s on reload",t=>{
    expect(boot(t)).toBe(t);
  });
  it("previews Zaun without changing the saved selection",()=>{
    expect(boot("bright","?style=zaun&vue=bilan")).toBe("zaun");
    expect(boot("zaun","?style=unknown")).toBe("zaun");
  });
  it("keeps Piltover as the default when preferences are missing or unavailable",()=>{
    expect(boot(null)).toBe("dark");
    expect(boot("obsolete")).toBe("dark");
    expect(boot(null,"",true)).toBe("dark");
    expect(boot(null,"?style=zaun",true)).toBe("zaun");
  });
});
