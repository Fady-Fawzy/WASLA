// These groups define the admin sidebar and its local links.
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
  ["People", HardHat, ["Clients", "Staff", "Job Applications", "Suppliers"]],
  [
    "Inventory",
    Boxes,
    [
      "Materials",
      "Warehouses",
      "Project Stock",
      "Project Material Requests",
      "Material Surplus",
      "Material Transfers",
    ],
  ],
  ["Procurement", ShoppingCart, ["Company Material Requests", "Supplier Offers"]],
  ["Finance", Coins, ["Payments"]],
  ["Communication", Mail, ["Complaints", "Messages"]],
  ["Management", Settings2, ["Reports", "User Accounts & Permissions"]],
];
export const adminPath = (label) =>
  label === "Overview"
    ? "/admin"
    : "/admin/" + label.toLowerCase().replace(/ & /g, "-").replaceAll(" ", "-");
