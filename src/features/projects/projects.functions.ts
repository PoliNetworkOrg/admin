import { createServerFn } from "@tanstack/react-start"

import { adminMiddleware, webContentWriteMiddleware } from "@/server/auth.middleware"

import {
  editProjectResourceInput,
  parseEditProjectForm,
  parseProjectForm,
  projectIdInput,
  projectResourceIdInput,
  projectResourceInput,
  reorderProjectResourcesInput,
  reorderProjectsInput,
} from "./projects.validation"
import type { Project } from "./types"

function projectFields(project: Project) {
  return {
    id: project.id,
    title: project.title,
    slug: project.slug,
    descriptionIt: project.descriptionIt,
    descriptionEn: project.descriptionEn,
    logo: project.logo,
    link: project.link,
    category: project.category,
  }
}

function projectFormData(data: ReturnType<typeof parseProjectForm>) {
  const formData = new FormData()
  formData.set("title", data.title)
  // Left out, a new project gets one generated from its title and an existing one keeps its own.
  if (data.slug) formData.set("slug", data.slug)
  formData.set("descriptionIt", data.descriptionIt)
  formData.set("descriptionEn", data.descriptionEn)
  formData.set("link", data.link ?? "")
  formData.set("category", data.category)
  if (data.logoFile) formData.set("logo", data.logoFile)
  return formData
}

export const getProjects = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }) => {
    const projects = await context.backend.web.projects.getAllProjects.query()
    return projects.map(projectFields)
  })

export const createProject = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(parseProjectForm)
  .handler(async ({ data, context }) => {
    const formData = projectFormData(data)
    const result = await context.backend.web.projects.addProject.mutate(formData)
    if ("error" in result) throw new Error(result.error)
    return projectFields(result)
  })

export const editProject = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(parseEditProjectForm)
  .handler(async ({ data, context }) => {
    const formData = projectFormData(data)
    formData.set("id", String(data.id))
    const result = await context.backend.web.projects.editProject.mutate(formData)
    if ("error" in result) throw new Error(result.error)
    return projectFields(result)
  })

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(projectIdInput)
  .handler(async ({ data, context }) => {
    const result = await context.backend.web.projects.deleteProject.mutate(data)
    if (result.error) throw new Error(result.error)
    return result
  })

export const reorderProjects = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(reorderProjectsInput)
  .handler(async ({ data, context }) => {
    const result = await context.backend.web.projects.reorderProjects.mutate(data)
    if (result.error) throw new Error(result.error)
    return result
  })

/** One project with the ways to use or get it (its resources), in website order; `null` if it doesn't exist. */
export const getProjectDetail = createServerFn()
  .middleware([adminMiddleware])
  .validator(projectIdInput)
  .handler(async ({ data, context }) => {
    const project = await context.backend.web.projects.getProject.query(data)
    if (!project) return null
    return {
      ...projectFields(project),
      resources: project.resources.map(({ id, kind, url, labelIt, labelEn }) => ({ id, kind, url, labelIt, labelEn })),
    }
  })

export const addProjectResource = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(projectResourceInput)
  .handler(async ({ data, context }) => {
    const result = await context.backend.web.projects.addProjectResource.mutate(data)
    if ("error" in result) throw new Error(result.error)
    return { id: result.id, kind: result.kind, url: result.url, labelIt: result.labelIt, labelEn: result.labelEn }
  })

export const editProjectResource = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(editProjectResourceInput)
  .handler(async ({ data, context }) => {
    const result = await context.backend.web.projects.editProjectResource.mutate(data)
    if ("error" in result) throw new Error(result.error)
    return { id: result.id, kind: result.kind, url: result.url, labelIt: result.labelIt, labelEn: result.labelEn }
  })

export const reorderProjectResources = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(reorderProjectResourcesInput)
  .handler(async ({ data, context }) => {
    const result = await context.backend.web.projects.reorderProjectResources.mutate(data)
    if (result.error) throw new Error(result.error)
    return result
  })

export const deleteProjectResource = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(projectResourceIdInput)
  .handler(async ({ data, context }) => {
    const result = await context.backend.web.projects.deleteProjectResource.mutate(data)
    if (result.error) throw new Error(result.error)
    return result
  })
