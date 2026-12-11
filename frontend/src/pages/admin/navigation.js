// These groups define the schema-aligned admin sidebar, links and legacy unsupported paths.
import {
  Boxes,
  Building2,
  ClipboardList,
  Coins,
  HardHat,
  LayoutDashboard,
  Mail,
  Settings2,
  ShoppingCart,
} from "lucide-react";

export const groups = [
  ["Main", LayoutDashboard, ["Overview"]],
  ["Operations", ClipboardList, ["Work Requests", "Site Inspections", "Quotations"]],
  ["Projects", Building2, ["Projects", "Tasks & Assignments"]],
  ["People", HardHat, ["Pending Accounts", "Job Applications", "Clients", "Staff", "Suppliers"]],
  [
    "Inventory",
    Boxes,
    [
      "Materials",
      "Warehouses",
      "Project Stock",
      "Project Material Requests",
      "Material Transfers",
    ],
  ],
  ["Procurement", ShoppingCart, ["Company Material Requests", "Supplier Offers"]],
  ["Finance", Coins, ["Payments"]],
  ["Communication", Mail, ["Complaints", "Messages"]],
  ["Management", Settings2, ["Reports", "User Accounts & Permissions"]],
];

export const legacyUnsupportedPaths = {
  "/admin/material-surplus": {
    title: "Material Surplus Unavailable",
    message: "Material surplus has no queue of its own any more. Stock left on a closed project is now offered as a suggested movement, to another project that needs it or back to a warehouse, and you approve or reject it under Suggested movements on Material Transfers.",
    targetLabel: "Open Suggested movements",
    targetPath: "/admin/material-transfers#suggested-movements",
  },
};

export const adminPath = (label) =>
  label === "Overview"
    ? "/admin"
    : "/admin/" + label.toLowerCase().replace(/ & /g, "-").replaceAll(" ", "-");
