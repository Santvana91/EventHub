const { test, expect } = require('@playwright/test');

test('Patched bookings summary and detail reconciliation', async ({ page }) => {
    const customerName = 'Santvana Singh';
    const customerEmail = 'santvana2416@gmail.com';
    const customerPhone = '9876543210';

    await page.goto('https://eventhub.rahulshettyacademy.com/login');
    await page.getByPlaceholder('you@email.com').fill(customerEmail);
    await page.getByLabel('Password').fill('Learning@123');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Logout')).toBeVisible();

    // Start with a clean booking list.
    await page.getByTestId('nav-bookings').click();
    await expect(
        page.getByRole('heading', { name: 'My Bookings' })
    ).toBeVisible();

    const clearButton = page.getByRole('button', { name: 'Clear all bookings' });
    if (await clearButton.isVisible()) {
        await clearButton.click();
    }

    // Create two live bookings.
    async function createBooking(eventTitle) {
        await page.goto('https://eventhub.rahulshettyacademy.com/events');
        await page.getByText(eventTitle, { exact: true }).waitFor();
        await page.getByText(eventTitle, { exact: true }).click();

        await page.getByPlaceholder('Your full name').fill(customerName);
        await page.getByPlaceholder('you@email.com').fill(customerEmail);
        await page.getByPlaceholder('+91 98765 43210').fill(customerPhone);

        await page.locator('.confirm-booking-btn').click();
        await expect(
            page.getByText(/Booking Confirmed!/)
        ).toBeVisible();

        const confirmationText = await page.locator('body').innerText();
        const bookingRef = confirmationText.match(/Booking Ref\s+([A-Z0-9-]+)/)?.[1];

        expect(bookingRef).toBeTruthy();
        return bookingRef;
    }

    const firstRef = await createBooking('Dilli Diwali Mela');
    const secondRef = await createBooking('World Tech Summit');

    // Fetch the live list, then alter exactly one record before the UI receives it.
    let patchedTarget;
    await page.route('**/api/bookings?**', async (route) => {
        if (route.request().method() !== 'GET') {
            await route.continue();
            return;
        }

        const response = await route.fetch();
        const payload = await response.json();
        const liveRecords = payload.data || [];
        const target = liveRecords.find(
            (booking) => booking.bookingRef === firstRef
        );

        expect(target).toBeTruthy();
        expect(liveRecords.find(
            (booking) => booking.bookingRef === secondRef
        )).toBeTruthy();

        target.bookingRef = `${firstRef}-PATCHED`;
        target.event.title = 'Patched Dilli Diwali Mela';
        target.quantity = 3;
        target.totalPrice = '900';

        if (target.event) {
            target.event.price = '300';
        }

        patchedTarget = {
            id: target.id,
            liveRef: firstRef,
            patchedRef: target.bookingRef,
            liveTitle: 'Dilli Diwali Mela',
            patchedTitle: target.event.title,
            liveQuantity: 1,
            patchedQuantity: target.quantity,
            liveTotal: '300',
            patchedTotal: target.totalPrice,
        };

        await route.fulfill({
            response,
            json: payload,
        });
    });

    await page.getByTestId('nav-bookings').click();
    await expect(
        page.getByRole('heading', { name: 'My Bookings' })
    ).toBeVisible();

    await expect.poll(() => patchedTarget).toBeTruthy();

    const patchedCard = page
        .getByTestId('booking-card')
        .filter({ hasText: patchedTarget.patchedRef });

    await expect(patchedCard).toHaveCount(1);
    await expect(patchedCard).toContainText(patchedTarget.patchedTitle);
    await expect(patchedCard).toContainText('3 tickets');
    await expect(patchedCard).toContainText('$900');

    const liveCard = page
        .getByTestId('booking-card')
        .filter({ hasText: secondRef });

    await expect(liveCard).toHaveCount(1);
    await expect(liveCard).toContainText('World Tech Summit');
    await expect(liveCard).toContainText(secondRef);

    // The card must keep its original booking ID for the detail request.
    const detailLink = patchedCard.getByRole('link', { name: 'View Details' });
    await expect(detailLink).toHaveAttribute(
        'href',
        new RegExp(`/bookings/${patchedTarget.id}$`)
    );

    await detailLink.click();

    await expect(
        page.getByText(patchedTarget.liveRef, { exact: true }).first()
    ).toBeVisible();
    await expect(
        page.getByRole('heading', {
            name: patchedTarget.liveTitle,
            exact: true,
        }).first()
    ).toBeVisible();

    const detailText = await page.locator('body').innerText();
    expect(detailText).toContain(patchedTarget.liveRef);
    expect(detailText).toContain(patchedTarget.liveTitle);
    expect(detailText).toContain(customerName);
    expect(detailText).toContain(customerEmail);
    expect(detailText).toContain(customerPhone);
    expect(detailText).toContain('Tickets\n1');
    expect(detailText).toContain('$300');
    expect(detailText).not.toContain(patchedTarget.patchedRef);
    expect(detailText).not.toContain(patchedTarget.patchedTitle);
    expect(detailText).not.toContain('$900');

    await expect(
        page.getByRole('link', { name: 'Back to My Bookings' })
    ).toBeVisible();

    await page.getByRole('link', { name: 'Back to My Bookings' }).click();
    await expect(
        page.getByRole('heading', { name: 'My Bookings' })
    ).toBeVisible();

    // Re-find both cards after navigation; the reference proves reconciliation.
    await expect(
        page.getByTestId('booking-card')
            .filter({ hasText: patchedTarget.patchedRef })
    ).toHaveCount(1);
    await expect(
        page.getByTestId('booking-card')
            .filter({ hasText: secondRef })
    ).toHaveCount(1);
});
