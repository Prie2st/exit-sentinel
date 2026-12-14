// /actions.json: tells Blink clients that exit links on this site are Solana Actions.
// e.g. https://exitsentinel.vercel.app/exit?mint=X unfurls as the Action at /api/actions/exit?mint=X.
import { ACTION_HEADERS } from "@/lib/actions";

export const GET = () =>
  Response.json(
    {
      rules: [
        { pathPattern: "/exit", apiPath: "/api/actions/exit" },
        { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
      ],
    },
    { headers: ACTION_HEADERS },
  );
export const OPTIONS = () => new Response(null, { headers: ACTION_HEADERS });
