const { test, expect } = require('@playwright/test');

test('Booking API cancellation cleanup', async ({ page, request }) => {
    const customerName = 'Santvana Singh';
    const customerEmail = 'santvana2416@gmail.com';
    const customerPhone = '9876543210';

    let createdBookingId;
    let createdBookingRef;

    try {
        // 1. Authenticate through the UI.
        await page.goto(
            'https://eventhub.rahulshettyacademy.com/login'
        );

        await page.getByPlaceholder('you@email.com')
            .fill(customerEmail);

        await page.getByLabel('Password')
            .fill('Learning@123');

        await page.getByRole('button', { name: 'Sign In' })
            .click();

        await expect(page.getByText('Logout')).toBeVisible();

        // 2. Save the browser authentication token.
        const token = await page.evaluate(() =>
            localStorage.getItem('eventhub_token')
        );

        expect(token).toBeTruthy();

        const apiHeaders = {
            Authorization: `Bearer ${token}`,
        };

        // 3. Select a runtime event with at least two available seats.
        const eventsResponse = await request.get(
            'https://api.eventhub.rahulshettyacademy.com/api/events?page=1&limit=12',
            { headers: apiHeaders }
        );

        expect(eventsResponse.status()).toBe(200);

        const eventsPayload = await eventsResponse.json();
        const liveEvents = eventsPayload.data || [];

        const selectedEvent = liveEvents.find(
            event => Number(event.availableSeats) >= 2
        );

        expect(selectedEvent).toBeTruthy();

        const eventId = selectedEvent.id;
        const eventTitle = selectedEvent.title;
        const eventPrice = Number(selectedEvent.price);
        const ticketQuantity = 2;

        // 4. Create a booking through the authenticated API.
        const createResponse = await request.post(
            'https://api.eventhub.rahulshettyacademy.com/api/bookings',
            {
                headers: apiHeaders,
                data: {
                    eventId,
                    customerName,
                    customerEmail,
                    customerPhone,
                    quantity: ticketQuantity,
                },
            }
        );

        expect(createResponse.status()).toBe(201);

        const createPayload = await createResponse.json();
        const booking = createPayload.data;

        createdBookingId = booking.id;
        createdBookingRef = booking.bookingRef;

        expect(createdBookingId).toBeTruthy();
        expect(createdBookingRef).toBeTruthy();
        expect(booking.eventId).toBe(eventId);
        expect(booking.customerName).toBe(customerName);
        expect(booking.customerEmail).toBe(customerEmail);
        expect(booking.customerPhone).toBe(customerPhone);
        expect(booking.quantity).toBe(ticketQuantity);
        expect(Number(booking.totalPrice))
            .toBe(ticketQuantity * eventPrice);

        // 5. Open My Bookings in the authenticated browser.
        await page.getByTestId('nav-bookings').click();

        await expect(
            page.getByRole('heading', { name: 'My Bookings' })
        ).toBeVisible();

        // 6. Locate the card by its booking reference, never by position.
        const bookingCard = page
            .getByTestId('booking-card')
            .filter({ hasText: createdBookingRef });

        await expect(bookingCard).toHaveCount(1);
        await expect(bookingCard).toContainText(eventTitle);
        await expect(bookingCard).toContainText(createdBookingRef);
        await expect(bookingCard).toContainText(
            `${ticketQuantity} tickets`
        );
        await expect(bookingCard).toContainText(
            `$${ticketQuantity * eventPrice}`
        );

        // 7. Verify the card links to the stored numeric booking ID.
        const viewDetailsLink = bookingCard
            .getByRole('link', { name: 'View Details' });

        await expect(viewDetailsLink).toHaveAttribute(
            'href',
            new RegExp(`/bookings/${createdBookingId}$`)
        );

        // 8. Verify the detail page against the created API booking.
        await viewDetailsLink.click();
        await expect(page).toHaveURL(/\/bookings\/\d+$/);

        await expect(
            page.getByText(createdBookingRef, { exact: true }).first()
        ).toBeVisible();

        await expect(
            page.getByRole('heading', {
                name: eventTitle,
                exact: true,
            }).first()
        ).toBeVisible();

        const detailText = await page.locator('body').innerText();

        expect(detailText).toContain('Payment Summary');
        expect(detailText).toContain(customerName);
        expect(detailText).toContain(customerEmail);
        expect(detailText).toContain(customerPhone);
        expect(detailText).toContain(`Tickets\n${ticketQuantity}`);
        expect(detailText).toContain(`$${eventPrice}`);
        expect(detailText).toContain(
            `$${ticketQuantity * eventPrice}`
        );

        expect(ticketQuantity * eventPrice)
            .toBe(Number(booking.totalPrice));

        // 9. Return to My Bookings before deleting the record.
        await page.getByRole('link', {
            name: 'Back to My Bookings',
        }).click();

        await expect(
            page.getByRole('heading', { name: 'My Bookings' })
        ).toBeVisible();

        await expect(
            page.getByTestId('booking-card')
                .filter({ hasText: createdBookingRef })
        ).toHaveCount(1);

        // 10. Cancel through the authenticated API using the booking ID.
        const cancelResponse = await request.delete(
            `https://api.eventhub.rahulshettyacademy.com/api/bookings/${createdBookingId}`,
            { headers: apiHeaders }
        );

        expect(cancelResponse.status()).toBe(200);

        const cancelPayload = await cancelResponse.json();

        expect(cancelPayload.success).toBe(true);
        expect(cancelPayload.message).toBe('Booking cancelled');

        // 11. Verify the booking ID is absent from subsequent API lookups.
        const listResponse = await request.get(
            'https://api.eventhub.rahulshettyacademy.com/api/bookings?page=1&limit=10',
            { headers: apiHeaders }
        );

        expect(listResponse.status()).toBe(200);

        const listPayload = await listResponse.json();
        const remainingBookings = listPayload.data || [];

        expect(
            remainingBookings.some(
                item => item.bookingRef === createdBookingRef
            )
        ).toBeFalsy();

        // 12. Reload the UI and confirm the card is gone.
        await page.goto(
            'https://eventhub.rahulshettyacademy.com/bookings'
        );

        await expect(
            page.getByRole('heading', { name: 'My Bookings' })
        ).toBeVisible();

        await expect(
            page.getByTestId('booking-card')
                .filter({ hasText: createdBookingRef })
        ).toHaveCount(0);

        await expect(
            page.getByText(createdBookingRef, { exact: true })
        ).toHaveCount(0);

    } finally {
        // Cleanup for an interrupted test or unexpected assertion failure.
        if (createdBookingId) {
            try {
                await request.delete(
                    `https://api.eventhub.rahulshettyacademy.com/api/bookings/${createdBookingId}`,
                    {
                        headers: {
                            Authorization:
                                `Bearer ${await page.evaluate(() =>
                                    localStorage.getItem('eventhub_token')
                                )}`,
                        },
                    }
                );
            } catch {
                // The booking may already have been cancelled.
            }
        }
    }
});