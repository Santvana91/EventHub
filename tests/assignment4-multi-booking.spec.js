const { test, expect } = require('@playwright/test');

test('Multiple bookings history validation', async ({ page }) => {
    const customerName = 'Santvana Singh';
    const customerEmail = 'santvana2416@gmail.com';
    const customerPhone = '9876543210';

    await page.goto('https://eventhub.rahulshettyacademy.com/login');
    await page.getByPlaceholder('you@email.com').fill(customerEmail);
    await page.getByLabel('Password').fill('Learning@123');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Logout')).toBeVisible();

    async function openFilteredEvent(searchText, category, city, eventTitle) {
        await page.goto('https://eventhub.rahulshettyacademy.com/events');
        await page.getByPlaceholder('Search events, venues…').fill(searchText);
        await page.locator('select').nth(0).selectOption(category);
        await page.locator('select').nth(1).selectOption(city);

        const eventCard = page
            .getByTestId('event-card')
            .filter({ hasText: eventTitle });

        await expect(eventCard).toHaveCount(1);
        await expect(eventCard).toBeVisible();

        const bookNowLink = eventCard.getByRole('link', { name: 'Book Now' });
        await expect(bookNowLink).toBeVisible();
        await expect(bookNowLink).toHaveAttribute('href', /\/events\/\d+$/);
        const bookingUrl = await bookNowLink.getAttribute('href');
        await page.goto(`https://eventhub.rahulshettyacademy.com${bookingUrl}`);
        await expect(page).toHaveURL(/\/events\/\d+$/);
    }

    async function fillCustomerDetails() {
        await page.getByPlaceholder('Your full name').fill(customerName);
        await page.getByPlaceholder('you@email.com').fill(customerEmail);
        await page.getByPlaceholder('+91 98765 43210').fill(customerPhone);
    }

    async function setTicketQuantity(quantity) {
        const plusButton = page.getByRole('button', { name: '+' });
        await expect(plusButton).toBeVisible();
        for (let clickCount = 1; clickCount < quantity; clickCount++) {
            await plusButton.click();
        }

        const bookingText = await page.locator('body').innerText();
        expect(bookingText).toContain(`× ${quantity} ticket`);
    }

    async function createBooking(searchText, category, city, eventTitle, quantity) {
        await openFilteredEvent(searchText, category, city, eventTitle);

        await expect(
            page.getByRole('heading', { name: eventTitle, exact: true }).first()
        ).toBeVisible();

        await setTicketQuantity(quantity);
        await fillCustomerDetails();

        await expect(
            page.getByPlaceholder('Your full name')
        ).toHaveValue(customerName);
        await expect(
            page.getByPlaceholder('you@email.com')
        ).toHaveValue(customerEmail);
        await expect(
            page.getByPlaceholder('+91 98765 43210')
        ).toHaveValue(customerPhone);

        const confirmButton = page.locator('.confirm-booking-btn');
        await expect(confirmButton).toBeEnabled();
        await confirmButton.click();

        await expect(page.getByText('Booking Confirmed!')).toBeVisible();
        const confirmationText = await page.locator('body').innerText();
        const bookingReference = confirmationText
            .match(/Booking Ref\s+([A-Z0-9-]+)/)?.[1];

        expect(bookingReference).toBeTruthy();

        const ticketMatch = confirmationText.match(/Tickets\s+(\d+)/);
        const totalMatch = confirmationText.match(/Total\s+\$([\d,]+)/);
        const ticketCount = Number(ticketMatch?.[1]);
        const total = Number(totalMatch?.[1]?.replace(/,/g, ''));

        expect(ticketCount).toBe(quantity);
        expect(total).toBeGreaterThan(0);

        return {
            eventTitle,
            bookingReference,
            ticketCount,
            total,
            customerName,
            customerEmail,
            customerPhone,
        };
    }

    const firstBooking = await createBooking(
        'World',
        'Conference',
        'Hyderabad',
        'World Tech Summit',
        1
    );

    const secondBooking = await createBooking(
        'Dilli',
        'Festival',
        'Delhi',
        'Dilli Diwali Mela',
        2
    );

    expect(firstBooking.bookingReference).not.toBe(
        secondBooking.bookingReference
    );
    expect(firstBooking.eventTitle).not.toBe(secondBooking.eventTitle);

    await page.getByTestId('nav-bookings').click();
    await expect(
        page.getByRole('heading', { name: 'My Bookings' })
    ).toBeVisible();

    const firstCard = page
        .getByTestId('booking-card')
        .filter({ hasText: firstBooking.bookingReference });
    const secondCard = page
        .getByTestId('booking-card')
        .filter({ hasText: secondBooking.bookingReference });

    await expect(firstCard).toHaveCount(1);
    await expect(firstCard).toContainText(firstBooking.bookingReference);
    await expect(firstCard).toContainText(firstBooking.eventTitle);
    await expect(firstCard).toContainText(
        `${firstBooking.ticketCount} ticket`
    );
    await expect(firstCard).toContainText(
        `$${firstBooking.total.toLocaleString('en-US')}`
    );

    await expect(secondCard).toHaveCount(1);
    await expect(secondCard).toContainText(secondBooking.bookingReference);
    await expect(secondCard).toContainText(secondBooking.eventTitle);
    await expect(secondCard).toContainText(
        `${secondBooking.ticketCount} tickets`
    );
    await expect(secondCard).toContainText(
        `$${secondBooking.total.toLocaleString('en-US')}`
    );

    async function verifyDetailCard(card, storedBooking, otherBooking) {
        const detailLink = card.getByRole('link', { name: 'View Details' });
        await expect(detailLink).toHaveAttribute(
            'href',
            /\/bookings\/\d+$/
        );
        const detailHref = await detailLink.getAttribute('href');
        const bookingId = detailHref.match(/\/bookings\/(\d+)$/)?.[1];
        expect(bookingId).toBeTruthy();

        await detailLink.click();
        await expect(page).toHaveURL(
            new RegExp(`/bookings/${bookingId}$`)
        );
        await expect(
            page.getByRole('heading', {
                name: storedBooking.eventTitle,
                exact: true,
            }).first()
        ).toBeVisible();
        await expect(
            page.getByText(storedBooking.bookingReference, { exact: true }).first()
        ).toBeVisible();

        const detailText = await page.locator('body').innerText();
        expect(detailText).toContain('Payment Summary');
        expect(detailText).toContain(storedBooking.eventTitle);
        expect(detailText).toContain(storedBooking.bookingReference);
        expect(detailText).toContain(storedBooking.customerName);
        expect(detailText).toContain(storedBooking.customerEmail);
        expect(detailText).toContain(storedBooking.customerPhone);
        expect(detailText).toContain(
            `Tickets\n${storedBooking.ticketCount}`
        );
        expect(detailText).toContain(
            `$${storedBooking.total.toLocaleString('en-US')}`
        );

        const priceMatch = detailText.match(
            /Price per ticket\s+\$([\d,]+)/
        );
        const pricePerTicket = Number(
            priceMatch?.[1]?.replace(/,/g, '') ?? 0
        );
        expect(pricePerTicket).toBeGreaterThan(0);
        expect(pricePerTicket * storedBooking.ticketCount)
            .toBe(storedBooking.total);

        expect(detailText).not.toContain(otherBooking.bookingReference);
        expect(detailText).not.toContain(otherBooking.eventTitle);

        await page.getByRole('link', { name: 'Back to My Bookings' }).click();
        await expect(
            page.getByRole('heading', { name: 'My Bookings' })
        ).toBeVisible();
    }

    await verifyDetailCard(firstCard, firstBooking, secondBooking);

    const secondCardAgain = page
        .getByTestId('booking-card')
        .filter({ hasText: secondBooking.bookingReference });
    await expect(secondCardAgain).toHaveCount(1);
    await verifyDetailCard(secondCardAgain, secondBooking, firstBooking);
});
