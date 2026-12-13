import {describe,expect,it} from "vitest";
import {getPlan,PLAN_CATALOG} from "../src/lib/billing/plans";
describe("SaaS plan catalogue",()=>{
 it("defines increasing investigation allowances",()=>{
  expect(PLAN_CATALOG.free.monthlyInvestigations).toBeLessThan(PLAN_CATALOG.developer.monthlyInvestigations);
  expect(PLAN_CATALOG.developer.monthlyInvestigations).toBeLessThan(PLAN_CATALOG.team.monthlyInvestigations);
  expect(PLAN_CATALOG.team.monthlyInvestigations).toBeLessThan(PLAN_CATALOG.agency.monthlyInvestigations);
 });
 it("falls back to the free plan for unknown keys",()=>expect(getPlan("not-a-plan")).toEqual(PLAN_CATALOG.free));
});
