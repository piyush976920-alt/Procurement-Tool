import React, { createContext, useContext, useState, useEffect } from "react";

const RoleContext = createContext(null);

export const RoleProvider = ({ children }) => {
  const [role, setRole] = useState(() => localStorage.getItem("proc_role") || null);
  const [userName, setUserName] = useState(() => localStorage.getItem("proc_user") || "");

  useEffect(() => {
    if (role) localStorage.setItem("proc_role", role);
    else localStorage.removeItem("proc_role");
  }, [role]);

  useEffect(() => {
    if (userName) localStorage.setItem("proc_user", userName);
  }, [userName]);

  const login = (r) => {
    const map = {
      admin: "Alex Admin",
      requester: "Sarah Johnson",
      approver: "Michael Chen",
      procurement: "Priya Patel",
      vendor: "Daniel Vendor",
    };
    setUserName(map[r] || "User");
    setRole(r);
  };

  const logout = () => {
    setRole(null);
    setUserName("");
    localStorage.removeItem("proc_role");
    localStorage.removeItem("proc_user");
  };

  return (
    <RoleContext.Provider value={{ role, userName, login, logout }}>
      {children}
    </RoleContext.Provider>
  );
};

export const useRole = () => useContext(RoleContext);
