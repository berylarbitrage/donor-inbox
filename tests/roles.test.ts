import { describe, expect, it, vi } from "vitest";
import {
  allowedPath,
  assignableBy,
  can,
  canChangeRole,
  homeFor,
  landingFor,
  loginForPath,
  ROLES,
} from "@/lib/roles";

vi.mock("server-only", () => ({}));

describe("role permissions", () => {
  it("only owner and admins export, delete and manage the team", () => {
    for (const r of ROLES) {
      const top = r === "admin" || r === "owner";
      expect(can(r, "export")).toBe(top);
      expect(can(r, "delete_applicant")).toBe(top);
      expect(can(r, "manage_team")).toBe(top);
      expect(can(r, "manage_admins")).toBe(r === "owner");
    }
  });
  it("coordinators edit; viewers only read", () => {
    expect(can("coordinator", "edit_applications")).toBe(true);
    expect(can("viewer", "edit_applications")).toBe(false);
    expect(can("viewer", "view_applications")).toBe(true);
  });
  it("partners and parents see the catalog only", () => {
    for (const r of ["partner", "parent"] as const) {
      expect(can(r, "view_catalog")).toBe(true);
      expect(can(r, "view_applications")).toBe(false);
    }
    expect(can("applicant", "view_catalog")).toBe(false);
  });
});

describe("where people land after sign-in", () => {
  it("everyone lands in the inbox", () => {
    expect(homeFor("viewer")).toBe("/admin");
    expect(homeFor("owner")).toBe("/admin");
  });
  it("admin pages need a staff role", () => {
    expect(landingFor("admin", "/admin/s/sterling")).toBe("/admin/s/sterling");
    expect(landingFor("applicant", "/admin")).toBe("/admin"); // then 404 from the layout
    expect(allowedPath("applicant", "/admin")).toBe(false);
    expect(allowedPath("viewer", "/admin/sites")).toBe(true);
  });
  it("expired links go back to the sign-in page", () => {
    expect(loginForPath("/admin")).toBe("/admin/login");
  });
});

describe("owner (super admin)", () => {
  it("nobody can change or remove the owner, or create another", () => {
    for (const actor of ["owner", "admin"] as const) {
      expect(canChangeRole(actor, "owner", "viewer")).toBe(false);
      expect(canChangeRole(actor, "owner", null)).toBe(false);
      expect(canChangeRole(actor, "viewer", "owner")).toBe(false);
    }
  });
  it("only the owner grants or removes admin", () => {
    expect(canChangeRole("owner", "coordinator", "admin")).toBe(true);
    expect(canChangeRole("owner", "admin", null)).toBe(true);
    expect(canChangeRole("admin", "coordinator", "admin")).toBe(false);
    expect(canChangeRole("admin", "admin", "viewer")).toBe(false);
    expect(canChangeRole("admin", "admin", null)).toBe(false);
  });
  it("admins still manage non-admin roles; others manage nothing", () => {
    expect(canChangeRole("admin", "applicant", "coordinator")).toBe(true);
    expect(canChangeRole("admin", "partner", null)).toBe(true);
    expect(canChangeRole("coordinator", "applicant", "viewer")).toBe(false);
  });
  it("the invite dropdown hides admin from admins", () => {
    expect(assignableBy("owner")).toContain("admin");
    expect(assignableBy("admin")).not.toContain("admin");
    expect(assignableBy("admin")).not.toContain("owner");
  });
  it("owner lands in the admin area", () => {
    expect(homeFor("owner")).toBe("/admin");
  });
});
