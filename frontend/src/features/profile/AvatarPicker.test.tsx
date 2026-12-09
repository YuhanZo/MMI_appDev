import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { account, TEST_USER } from '../../test/account'
import type { AuthUser } from '../../types'
import AvatarPicker from './AvatarPicker'

const WITH_PHOTO: AuthUser = { ...TEST_USER, avatar_url: '/api/profile/avatar?v=1' }

const png = (name = 'me.png', type = 'image/png') => new File([new Uint8Array([137, 80, 78, 71])], name, { type })

/** The picture "loads" as width x height, as a browser would report it. */
function loadPicture(width: number, height: number) {
  const img = screen.getByAltText('Your photo') as HTMLImageElement
  Object.defineProperty(img, 'naturalWidth', { value: width })
  Object.defineProperty(img, 'naturalHeight', { value: height })
  fireEvent.load(img)
  return img
}

let drawImage: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:photo'), revokeObjectURL: vi.fn() }))
  drawImage = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(),
    drawImage,
    fillStyle: '',
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done) {
    done(new Blob([`${this.width}x${this.height}`], { type: 'image/jpeg' }))
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function setup(user: AuthUser = TEST_USER) {
  const updateAccount = vi.fn()
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = init?.method === 'DELETE' ? { ...TEST_USER, avatar_url: null } : WITH_PHOTO
    return { ok: true, status: 200, statusText: 'OK', json: async () => body } as Response
  })
  vi.stubGlobal('fetch', fetchMock)
  render(<AvatarPicker initials="DU" />, { wrapper: account({ user, updateAccount }) })
  return { updateAccount, fetchMock }
}

describe('AvatarPicker', () => {
  it('shows the initials until a photo is added', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Add a profile photo' })).toHaveTextContent('DU')
    expect(screen.getByRole('button', { name: 'Upload photo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
  })

  it('shows the photo when there is one', () => {
    setup(WITH_PHOTO)
    const button = screen.getByRole('button', { name: 'Change profile photo' })
    expect(button.querySelector('img')).toHaveAttribute('src', '/api/profile/avatar?v=1')
    expect(screen.getByRole('button', { name: 'Change photo' })).toBeInTheDocument()
  })

  it('turns away files that are not PNG, JPEG or WebP', async () => {
    setup()
    const user = userEvent.setup({ applyAccept: false })
    await user.upload(screen.getByLabelText('Profile photo file'), png('me.gif', 'image/gif'))
    expect(screen.getByRole('alert')).toHaveTextContent('Use a PNG, JPEG or WebP image.')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('frames the picture, then uploads a 256x256 crop and shows it', async () => {
    const { updateAccount, fetchMock } = setup()
    const user = userEvent.setup()
    await user.upload(screen.getByLabelText('Profile photo file'), png())
    expect(screen.getByRole('dialog', { name: 'Profile photo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled() // until the picture loads
    loadPicture(800, 400)

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    // Zoom 1, centered: the middle 400x400 of an 800x400 picture.
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 200, 0, 400, 400, 0, 0, 256, 256)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/profile/avatar')
    expect(init?.method).toBe('POST')
    expect(await ((init!.body as FormData).get('file') as Blob).text()).toBe('256x256')
    expect(updateAccount).toHaveBeenCalledWith(WITH_PHOTO)
  })

  it('moves and zooms the picture, but never past its edges', async () => {
    setup()
    const user = userEvent.setup()
    await user.upload(screen.getByLabelText('Profile photo file'), png())
    const img = loadPicture(800, 400) // 480x240 on screen in the 240 px frame
    const frame = screen.getByRole('group', { name: /Photo position/ })

    frame.focus()
    for (let i = 0; i < 20; i++) await user.keyboard('{ArrowRight}') // 200 px, but only 120 fit
    expect(img.style.transform).toContain('translate(120px, 0px)')

    fireEvent.change(screen.getByRole('slider', { name: 'Zoom' }), { target: { value: '2' } })
    expect(img.style.width).toBe('960px')

    await user.click(screen.getByRole('button', { name: 'Save' }))
    // Zoom 2 (1.2 screen px per picture px), moved 120 px right: the crop starts further left.
    const [, x, y, size] = drawImage.mock.calls[0]
    expect(size).toBeCloseTo(200)
    expect(x).toBeCloseTo(400 - (120 + 120) / 1.2)
    expect(y).toBeCloseTo(100)
  })

  it('opens the picker from the Upload photo button too', async () => {
    setup()
    const user = userEvent.setup()
    const click = vi.spyOn(screen.getByLabelText('Profile photo file'), 'click')
    await user.click(screen.getByRole('button', { name: 'Upload photo' }))
    expect(click).toHaveBeenCalled()
  })

  it('shows only the photo, without buttons, when withActions is off', () => {
    vi.stubGlobal('fetch', vi.fn())
    render(<AvatarPicker initials="DU" withActions={false} />, { wrapper: account({ user: WITH_PHOTO }) })
    expect(screen.getByRole('button', { name: 'Change profile photo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change photo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
  })

  it('closes without uploading on Cancel', async () => {
    const { fetchMock } = setup()
    const user = userEvent.setup()
    await user.upload(screen.getByLabelText('Profile photo file'), png())
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('removes the photo', async () => {
    const { updateAccount, fetchMock } = setup(WITH_PHOTO)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(fetchMock).toHaveBeenCalledWith('/api/profile/avatar', expect.objectContaining({ method: 'DELETE' }))
    await act(async () => {})
    expect(updateAccount).toHaveBeenCalledWith({ ...TEST_USER, avatar_url: null })
  })
})
