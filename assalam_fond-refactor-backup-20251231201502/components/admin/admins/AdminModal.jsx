"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function AdminModal({
  isOpen,
  onClose,
  editingAdmin = null,
  showInvitation = false,
  invitationLink = "",
  formData = { name: "", role: "" },
  onFormDataChange,
  onSubmit,
  onCopyInvitation,
  onBackFromInvitation,
}) {
  const [localFormData, setLocalFormData] = useState(formData);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Keep local form data in sync with props
  useEffect(() => {
    setLocalFormData(formData);
    setError("");
  }, [formData, isOpen]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSubmit(e, localFormData);
    } catch (submitError) {
      setError(submitError.message || "Could not save this administrator.");
    } finally {
      setSaving(false);
    }
  };

  const handleInputChange = (field, value) => {
    const newData = { ...localFormData, [field]: value };
    setLocalFormData(newData);
    onFormDataChange?.(newData);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-600 rounded-lg p-6 w-full max-w-md mx-4 text-gray-900 dark:text-slate-100">
        <h3 className="text-lg font-semibold mb-4 text-gray-800 dark:text-white">
          {showInvitation
            ? "Invitation Created"
            : editingAdmin
              ? "Edit Admin"
              : "Add New Admin"}
        </h3>

        {showInvitation ? (
          <div>
            <p className="mb-4 text-sm text-gray-600 dark:text-slate-300">
              Invitation link for <strong>{localFormData.name}</strong> has been
              generated. Share this link:
            </p>
            <div className="mb-4">
              <Input
                value={invitationLink}
                readOnly
                className="pr-20 dark:bg-slate-700 dark:border-slate-600 dark:text-white"
              />
              <Button className="ml-2" onClick={onCopyInvitation}>
                Copy
              </Button>
            </div>
            <div className="flex justify-end space-x-2">
              <Button
                type="button"
                variant="outline"
                onClick={onBackFromInvitation}
              >
                Back
              </Button>
              <Button type="button" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            {error && (
              <p
                role="alert"
                className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300"
              >
                {error}
              </p>
            )}
            {!editingAdmin && (
              <div className="mb-4">
                <label
                  htmlFor="admin-email"
                  className="mb-1 block text-sm font-medium text-gray-700 dark:text-slate-300"
                >
                  Email
                </label>
                <Input
                  id="admin-email"
                  type="email"
                  className="dark:bg-slate-700 dark:border-slate-600 dark:text-white"
                  value={localFormData.email || ""}
                  onChange={(e) => handleInputChange("email", e.target.value)}
                  required
                  disabled={saving}
                />
              </div>
            )}
            <div className="mb-4">
              <label
                htmlFor="name"
                className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1"
              >
                Name
              </label>
              <Input
                id="name"
                className="dark:bg-slate-700 dark:border-slate-600 dark:text-white"
                value={localFormData.name}
                onChange={(e) => handleInputChange("name", e.target.value)}
                required
                disabled={saving}
              />
            </div>
            <div className="mb-4">
              <label
                htmlFor="role"
                className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1"
              >
                Role
              </label>
              <Select
                value={localFormData.role}
                onValueChange={(value) => handleInputChange("role", value)}
                disabled={saving}
              >
                <SelectTrigger className="dark:bg-slate-700 dark:border-slate-600 dark:text-white">
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="super_admin">Super Admin</SelectItem>
                  <SelectItem value="content_manager">
                    Content Manager
                  </SelectItem>
                  <SelectItem value="messages_manager">
                    Messages Manager
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex justify-end space-x-2">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving
                  ? "Saving…"
                  : editingAdmin
                    ? "Update"
                    : "Create Invitation"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
