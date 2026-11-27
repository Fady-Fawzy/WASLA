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
  ["People", HardHat, ["Pending Accounts", "Clients", "Staff", "Suppliers"]],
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
  "/admin/job-applications": {
    title: "Job Applications Unavailable",
    message: "Public job applicant tables are omitted from the approved SQL schema. Use Pending Accounts to review Client and Supplier registrations or User Accounts to manage internal staff.",
    targetLabel: "Open Pending Accounts",
    targetPath: "/admin/pending-accounts",
  },
  "/admin/material-surplus": {
    title: "Material Surplus Unavailable",
    message: "Dedicated material surplus queues are omitted from the approved SQL schema. Review Warehouse and Project Stock balances or create a Material Transfer instead.",
    targetLabel: "Open Material Transfers",
    targetPath: "/admin/material-transfers",
  },
};

export const adminPath = (label) =>
  label === "Overview"
    ? "/admin"
    : "/admin/" + label.toLowerCase().replace(/ & /g, "-").replaceAll(" ", "-");
