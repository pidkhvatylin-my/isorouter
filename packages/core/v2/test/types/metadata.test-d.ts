/** TYP-8: its own program would be needed to see an empty `RouteMetadata`. */
import { createCoreRouter } from "#router";

declare module "#router" {
  interface RouteMetadata {
    title: string;
    robots?: "all" | "none";
  }
}

const router = createCoreRouter([
  { path: "/", metadata: { title: "Home" } },
  { path: "u/:id", metadata: ({ params }) => ({ title: params.id ?? "" }) },
]);

const { metadata } = router.getSnapshot();
export const title: string | undefined = metadata.title;
// @ts-expect-error TYP-8 every field may be missing
export const required: string = metadata.title;

// @ts-expect-error TYP-8 a required field is missing
createCoreRouter([{ path: "/", metadata: { robots: "all" } }]);
// @ts-expect-error TYP-8 a wrong value
createCoreRouter([{ path: "/", metadata: { title: "a", robots: "x" } }]);
// @ts-expect-error TYP-8 title belongs in metadata
createCoreRouter([{ path: "/", title: "Home" }]);
