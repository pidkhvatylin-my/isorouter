import { guards } from "./guards";
import type { Scenario } from "./harness";
import { interception } from "./interception";
import { lifecycle } from "./lifecycle";
import { matching } from "./matching";
import { screens } from "./screens";

export const scenarios: readonly Scenario[] = [
  ...matching,
  ...lifecycle,
  ...interception,
  ...guards,
  ...screens,
];
