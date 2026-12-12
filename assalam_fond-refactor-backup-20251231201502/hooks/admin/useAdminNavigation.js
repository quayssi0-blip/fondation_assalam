"use client";
import {
  FileText,
  Folder,
  Home,
  Mail,
  MessageCircle,
  BarChart3,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "./useAuth";

export function useAdminNavigation() {
  const [activeMenu, setActiveMenu] = useState("dashboard");
  const { currentAdmin } = useAuth();

  const allMenuItems = useMemo(
    () => [
      {
        id: "dashboard",
        label: "Dashboard",
        icon: Home,
        roles: ["super_admin", "content_manager", "messages_manager", "admin"],
      },
      {
        id: "analytics",
        label: "Analytics",
        icon: BarChart3,
        roles: ["super_admin", "content_manager", "messages_manager", "admin"],
      },
      { id: "admins", label: "Admins", icon: Users, roles: ["super_admin"] },
      {
        id: "posts",
        label: "Blog Posts",
        icon: FileText,
        roles: ["super_admin", "content_manager", "admin"],
      },
      {
        id: "comments",
        label: "Comments",
        icon: MessageCircle,
        roles: ["super_admin", "messages_manager", "admin"],
      },
      {
        id: "messages",
        label: "Messages",
        icon: Mail,
        roles: ["super_admin", "messages_manager", "admin"],
      },
      {
        id: "projects",
        label: "Projects",
        icon: Folder,
        roles: ["super_admin", "content_manager", "admin"],
      },
    ],
    [],
  );

  const menuItems = useMemo(() => {
    if (!currentAdmin?.role) return allMenuItems;

    return allMenuItems.filter((item) =>
      item.roles.includes(currentAdmin.role),
    );
  }, [currentAdmin?.role, allMenuItems]);

  useEffect(() => {
    if (menuItems.length && !menuItems.some((item) => item.id === activeMenu)) {
      setActiveMenu(menuItems[0].id);
    }
  }, [activeMenu, menuItems]);

  const handleMenuClick = (id) => {
    if (id !== activeMenu) {
      setActiveMenu(id);
    }
  };

  const getActiveMenuItem = () => {
    return menuItems.find((item) => item.id === activeMenu) || menuItems[0];
  };

  const getMenuItemById = (id) => {
    return menuItems.find((item) => item.id === id);
  };

  return {
    activeMenu,
    menuItems,
    setActiveMenu,
    handleMenuClick,
    getActiveMenuItem,
    getMenuItemById,
  };
}
