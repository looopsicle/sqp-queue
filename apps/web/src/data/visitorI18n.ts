export type VisitorLang = "en" | "id";

export interface VisitorCopy {
  welcome: {
    title: string;
    subtitle: string;
    googleButton: string;
    guestButton: string;
    heroAlt: string;
    logoAlt: string;
    signingInGuest: string;
    signingInGoogle: string;
  };
  onboarding: {
    bubbleTitle: string;
    heading: string;
    subtitle: string;
    hasTicketCta: string;
    exploreFirstCta: string;
    alpacaAlt: string;
    turtleAlt: string;
  };
  ticketReady: {
    title: string;
    subtitle: string;
    headline: string;
    summaryFallback: string;
    viewMyTicket: string;
    backToHome: string;
    celebrationAlt: string;
  };
  home: {
    heroTitle: string;
    heroSubtitleLine1: string;
    heroSubtitleLine2: string;
    profileAria: string;
    yourTicketHeading: string;
    seeAll: string;
    scanQrButton: string;
    noTicketsTitle: string;
    noTicketsDesc: string;
    viewTicket: string;
    exploreHeading: string;
    viewDetail: string;
    carouselLabel: string;
    prevSlide: string;
    nextSlide: string;
    chooseSlide: string;
    slideOf: (index: number, total: number) => string;
    goToSlide: (index: number) => string;
    announcedSlide: (index: number, total: number) => string;
  };
  statuses: {
    open: string;
    paused: string;
    closed: string;
    pausedShort: string;
    closedShort: string;
    rainClosedShort: string;
    expired: string;
  };
  detail: {
    backHomeAria: string;
    minWait: string;
    inQueue: string;
    description: string;
    readMore: string;
    showLess: string;
    smartAlerts: string;
    smartAlertsSub: string;
    smartAlertOn: string;
    smartAlertOff: string;
    requirements: string;
    safetyInfo: string;
    operatingHours: string;
    price: string;
    claimFreePass: string;
    viewMyTicket: string;
    claimModalTitle: string;
    claimModalQuestion: string;
    claimModalHint: string;
    claimModalConfirm: string;
    claimModalCancel: string;
  };
  ropesHub: {
    title: string;
    intro: string;
    registeredActivities: string;
    queuesBadge: string;
    tapToView: string;
    courseDoneBadge: string;
    finishEarlyCta: string;
    finishEarlyHint: string;
    activities: {
      id: "kiddy-rope" | "rope-course" | "roll-glider";
      name: string;
      code: string;
    }[];
  };
  queue: {
    emptyTitle: string;
    emptyDesc: string;
    scanQrCta: string;
    backHome: string;
    backAria: string;
    includes: string;
    yourPosition: string;
    estimatedBoarding: string;
    arriveEarly: string;
    joinedAt: (time: string) => string;
    redeemBeforeBoarding: string;
    joinQueue: string;
    confirmTicket: string;
    confirmedBadge: string;
    ticketExpired: string;
    rideClosed: string;
    ridePaused: string;
    rideRaining: string;
    receiptId: string;
    youNode: string;
    joinModalTitle: string;
    joinModalBody: (attractionName: string) => string;
    joinModalNote: string;
    joinModalConfirm: string;
    confirmModalTitle: string;
    confirmModalBody: string;
    confirmModalYes: string;
    cancel: string;
    expiredWarning: string;
    closedWarning: (name: string) => string;
    pausedWarning: (name: string) => string;
    rainNoticeTitle: string;
    rainWarning: string;
  };
  tickets: {
    myTicketsTab: string;
    myHistoryTab: string;
    headingLine1: string;
    headingTickets: string;
    headingHistory: string;
    scanQr: string;
    emptyActiveTitle: string;
    emptyActiveDesc: string;
    emptyHistoryTitle: string;
    emptyHistoryDesc: string;
    viewTicket: string;
    usedBadge: string;
    todayLabel: string;
    wallClaimHomeSummary: string;
    wallClaimListSummary: string;
    wallClaimMembers: string;
    wallClaimValidToday: string;
    wallClaimIncludes: string[];
  };
  profile: {
    title: string;
    guestName: string;
    guestSubtitle: string;
    guestPill: string;
    accountPill: string;
    accountDataTitle: string;
    accountDataSub: string;
    googleUpgradeTitle: string;
    googleUpgradeSub: string;
    historyTitle: string;
    historySub: string;
    languageTitle: string;
    languageSub: string;
    workerPortalTitle: string;
    workerPortalSub: string;
    logoutTitle: string;
    logoutGuestTitle: string;
    logoutSub: string;
    logoutGuestSub: string;
    back: string;
    personalInfoHeading: string;
    editAccountSub: string;
    usernameLabel: string;
    emailLabel: string;
    phoneLabel: string;
    editAccountData: string;
    changePassword: string;
    saveChanges: string;
    cancel: string;
    emailNotice: string;
    currentPasswordLabel: string;
    newPasswordLabel: string;
    updatePassword: string;
    showPassword: string;
    hidePassword: string;
    passwordToggleWarning: string;
    logoutModalTitle: string;
    logoutModalGuestTitle: string;
    logoutModalBody: (username: string) => string;
    logoutModalGuestBody: string;
    logoutModalConfirm: string;
    savedModalTitle: string;
    savedModalBody: string;
    passwordModalTitle: string;
    passwordModalBody: string;
    done: string;
    securityNote: string;
    validationUsername: string;
    validationEmail: string;
    validationPassword: string;
  };
  nav: {
    home: string;
    tickets: string;
    profile: string;
    primaryAria: string;
    workerQrPill: string;
  };
  notifications: {
    regionAria: string;
    dismissAria: string;
  };
  errors: {
    joinQueueFailed: string;
    dbConnectFailed: string;
    guestSessionFailed: string;
    serverConnectFailed: string;
    googleSignInFailed: string;
    profileUpdateFailed: string;
    passwordUpdateFailed: string;
    passwordDbUpdateFailed: string;
  };
  googleChooser: {
    title: string;
    subtitlePrefix: string;
    subtitlePark: string;
    previewTag: string;
    continueGuest: string;
    closeAria: string;
  };
  scanner: {
    databaseSynced: string;
    titleQrClaim: string;
    titlePosOcr: string;
    subtitleQrClaim: string;
    closeAria: string;
    tabQrClaim: string;
    tabPosOcr: string;
    stopCamera: string;
    startCamera: string;
    uploadQrImage: string;
    cameraAimHint: string;
    manualInputLabel: string;
    manualInputPlaceholder: string;
    claimButton: string;
    activeQrsHeading: (count: number) => string;
    createInWorker: string;
    allQrsClaimedPrefix: string;
    allQrsClaimedSuffix: string;
    participantsUnit: string;
    posBreakdown: (pos: string, adult: number, child: number) => string;
    scanAndClaim: string;
    ocrStepHeading: string;
    openCamera: string;
    uploadImage: string;
    uploadedReceiptAlt: string;
    uploadedPrefix: string;
    processedResolution: (w: number, h: number) => string;
    orderRefLabel: string;
    orderNumberLabel: string;
    dateLabel: string;
    totalTaxLabel: string;
    scanningReceipt: string;
    scanReceiptCta: string;
    confidenceSuffix: string;
    readyBadge: string;
    loadTicketsCta: (count: number) => string;
    errors: {
      enterQrFirst: string;
      claimFailed: string;
      dbConnectFailed: string;
      qrNotReadable: string;
      qrFileReadFailed: string;
      cameraUnavailable: string;
      cameraDenied: string;
      receiptReadFailed: string;
    };
    statusNotes: {
      scanningQrImage: string;
      detectedMethod: (method: string, code: string) => string;
      cameraActive: string;
      detectedCamera: (code: string) => string;
    };
  };
}

export const VISITOR_COPY: Record<VisitorLang, VisitorCopy> = {
  en: {
    welcome: {
      title: "Welcome!",
      subtitle: "Sign in to access your virtual queues and park tickets.",
      googleButton: "Continue with Google",
      guestButton: "Continue as Guest",
      heroAlt: "Roll Glider, Wall Climbing, and SQP Express at Scientia Square Park",
      logoAlt: "SQP Park",
      signingInGuest: "Preparing guest session...",
      signingInGoogle: "Signing in with Google...",
    },
    onboarding: {
      bubbleTitle: "Have a Ticket?",
      heading: "Let's Get Started!",
      subtitle: "Link your ticket to get started, or explore the park first",
      hasTicketCta: "Yes, I have ticket",
      exploreFirstCta: "Explore First",
      alpacaAlt: "Scientia Square Park Alpaca",
      turtleAlt: "Scientia Square Park Tortoise",
    },
    ticketReady: {
      title: "Ticket Result",
      subtitle: "Booking Confirmation",
      headline: "Your ticket is ready!",
      summaryFallback: "Your ticket has been successfully saved to your account",
      viewMyTicket: "View My Ticket",
      backToHome: "Back to Home",
      celebrationAlt: "Scientia Square Park visitors celebrating with alpacas",
    },
    home: {
      heroTitle: "Let's Explore SQP!",
      heroSubtitleLine1: "Discover fun, nature,",
      heroSubtitleLine2: "and adventure",
      profileAria: "Open Profile",
      yourTicketHeading: "Your Ticket",
      seeAll: "See All",
      scanQrButton: "Scan QR / Receipt",
      noTicketsTitle: "No active tickets yet",
      noTicketsDesc: "Scan your park QR or receipt to add tickets to your account.",
      viewTicket: "View Ticket",
      exploreHeading: "Explore Attractions",
      viewDetail: "View Detail",
      carouselLabel: "Your active tickets",
      prevSlide: "Previous ticket",
      nextSlide: "Next ticket",
      chooseSlide: "Choose a ticket",
      slideOf: (index, total) => `${index} of ${total}`,
      goToSlide: (index) => `Go to ticket ${index}`,
      announcedSlide: (index, total) => `Ticket ${index} of ${total}`,
    },
    statuses: {
      open: "Operational",
      paused: "Paused",
      closed: "Closed Today",
      pausedShort: "Queue Paused",
      closedShort: "Closed",
      rainClosedShort: "Rain · Closed",
      expired: "Expired",
    },
    detail: {
      backHomeAria: "Back to Home",
      minWait: "min wait",
      inQueue: "in queue",
      description: "Description",
      readMore: "read more...",
      showLess: "show less",
      smartAlerts: "Smart Alerts",
      smartAlertsSub: "Notify me when under 20 min",
      smartAlertOn: "ON",
      smartAlertOff: "OFF",
      requirements: "Requirements",
      safetyInfo: "Safety Information",
      operatingHours: "Operating Hours",
      price: "Price",
      claimFreePass: "Claim My Ticket",
      viewMyTicket: "View My Ticket",
      claimModalTitle: "Ready for Wall Climbing?",
      claimModalQuestion: "Are you sure you want to claim a Wall Climbing session?",
      claimModalHint: "Get ready to challenge yourself and reach new heights!",
      claimModalConfirm: "Yes, Claim Now",
      claimModalCancel: "Cancel",
    },
    ropesHub: {
      title: "Your Queues",
      intro:
        "Your tickets have been successfully added to the queue. Tap an activity to view your queue number and estimated boarding time.",
      registeredActivities: "Registered Activities",
      queuesBadge: "3 Queues",
      tapToView: "Tap to view queue status",
      courseDoneBadge: "Redeemed",
      finishEarlyCta: "Finish Adventure Ropes",
      finishEarlyHint: "Already finished playing without Roll Glider? Tap above to move this ticket to My History.",
      activities: [
        { id: "kiddy-rope", name: "Kiddy Rope", code: "KR" },
        { id: "rope-course", name: "Rope Course", code: "RC" },
        { id: "roll-glider", name: "Roll Glider", code: "RG" },
      ],
    },
    queue: {
      emptyTitle: "No Tickets Yet",
      emptyDesc:
        "Scan a ride claim QR from staff (SQP Express / Roll Glider) or claim Wall Climbing to add a ticket.",
      scanQrCta: "Scan Claim QR",
      backHome: "Back to Home",
      backAria: "Back",
      includes: "Includes",
      yourPosition: "Your Position",
      estimatedBoarding: "Estimated Boarding Time",
      arriveEarly: "Please arrive 10 minutes before boarding",
      joinedAt: (time) => `You joined queue at ${time}`,
      redeemBeforeBoarding: "Redeem this ticket before boarding",
      joinQueue: "Join Queue",
      confirmTicket: "Redeem",
      confirmedBadge: "Redeemed",
      ticketExpired: "Ticket Expired",
      rideClosed: "Ride Closed",
      ridePaused: "Queue Paused",
      rideRaining: "Closed Due to Rain",
      receiptId: "Receipt ID",
      youNode: "YOU",
      joinModalTitle: "Join the Queue?",
      joinModalBody: (attractionName) =>
        `Are you sure you want to join the ${attractionName} queue?`,
      joinModalNote: "Your live queue number will be assigned once you confirm.",
      joinModalConfirm: "Yes, Join Queue",
      confirmModalTitle: "Redeem This Ticket?",
      confirmModalBody:
        "Are you sure you want to redeem this ticket? Usage history & timestamps will be saved to My History.",
      confirmModalYes: "Yes, Redeem",
      cancel: "Cancel",
      expiredWarning:
        "This ticket has expired after today's park closing time.",
      closedWarning: (name) =>
        `${name} is CLOSED today. New queue joins are unavailable.`,
      pausedWarning: (name) =>
        `${name} is temporarily PAUSED. Visitors already in queue are still served.`,
      rainNoticeTitle: "Weather Safety Notice",
      rainWarning:
        "Adventure Ropes does not operate during rain for your safety while playing.",
    },
    tickets: {
      myTicketsTab: "My Tickets",
      myHistoryTab: "My History",
      headingLine1: "MY",
      headingTickets: "TICKETS",
      headingHistory: "HISTORY",
      scanQr: "Scan QR / Receipt",
      emptyActiveTitle: "No active tickets",
      emptyActiveDesc: "Scan a claim QR or explore attractions to add tickets.",
      emptyHistoryTitle: "No ticket history yet",
      emptyHistoryDesc: "Redeemed rides will appear here — tap any card to view proof.",
      viewTicket: "View Ticket",
      usedBadge: "Redeemed",
      todayLabel: "Today",
      wallClaimHomeSummary: "1 Person",
      wallClaimListSummary: "1 Ticket • 1 Guest",
      wallClaimMembers: "1 Member",
      wallClaimValidToday: "valid today",
      wallClaimIncludes: [
        "1 climber free admission",
        "Full safety harness & helmet rental",
        "Saved to Visitor Account",
      ],
    },
    profile: {
      title: "Profile",
      guestName: "Guest",
      guestSubtitle: "Visiting Scientia Square Park",
      guestPill: "Guest Session",
      accountPill: "SQP Visitor",
      accountDataTitle: "Account Data",
      accountDataSub: "View & edit personal information",
      googleUpgradeTitle: "Sign in with Google",
      googleUpgradeSub: "Save & sync your guest tickets permanently",
      historyTitle: "Ticket History",
      historySub: "View your past & redeemed rides",
      languageTitle: "Language",
      languageSub: "Switch between English & Bahasa Indonesia",
      workerPortalTitle: "Staff Portal (/worker)",
      workerPortalSub: "Issue & manage ride QR tickets",
      logoutTitle: "Logout",
      logoutGuestTitle: "Exit Guest Session",
      logoutSub: "Sign out of your account",
      logoutGuestSub: "Clear guest session & return to login",
      back: "Back",
      personalInfoHeading: "Personal Information",
      editAccountSub: "Update your profile contact details",
      usernameLabel: "Username",
      emailLabel: "Email",
      phoneLabel: "Phone Number",
      editAccountData: "Edit Account Data",
      changePassword: "Change Password",
      saveChanges: "Save Changes",
      cancel: "Cancel",
      emailNotice:
        "Changes will immediately reflect across your active tickets and profile.",
      currentPasswordLabel: "Current Password",
      newPasswordLabel: "New Password",
      updatePassword: "Update Password",
      showPassword: "Show",
      hidePassword: "Hide",
      passwordToggleWarning:
        "Warning: this will display your password on the screen.",
      logoutModalTitle: "Logout?",
      logoutModalGuestTitle: "Exit Guest Session?",
      logoutModalBody: (username) =>
        `Are you sure you want to log out of ${username}?`,
      logoutModalGuestBody:
        "Return to the Scientia Square Park sign-in screen?",
      logoutModalConfirm: "Yes, Exit",
      savedModalTitle: "Changes Saved!",
      savedModalBody: "Your account information has been updated.",
      passwordModalTitle: "Password Updated!",
      passwordModalBody: "Your account password has been changed successfully.",
      done: "Done",
      securityNote: "Protected by Scientia Square Park session security.",
      validationUsername: "Username must be at least 3 characters.",
      validationEmail: "Please enter a valid email address.",
      validationPassword: "Password must be at least 8 characters.",
    },
    nav: {
      home: "Home",
      tickets: "Tickets",
      profile: "Profile",
      primaryAria: "Visitor Primary Navigation",
      workerQrPill: "Worker QR",
    },
    notifications: {
      regionAria: "Notifications",
      dismissAria: "Dismiss notification",
    },
    errors: {
      joinQueueFailed: "Failed to join virtual queue.",
      dbConnectFailed: "Failed to connect to database server.",
      guestSessionFailed: "Failed to start guest session.",
      serverConnectFailed: "Cannot connect to server.",
      googleSignInFailed: "Google sign-in failed.",
      profileUpdateFailed: "Failed updating profile",
      passwordUpdateFailed: "Password update failed",
      passwordDbUpdateFailed: "Failed updating password in database.",
    },
    googleChooser: {
      title: "Choose an account",
      subtitlePrefix: "to continue to",
      subtitlePark: "Scientia Square Park Queue",
      previewTag: "Sign in with Google",
      continueGuest: "Continue as Guest",
      closeAria: "Close Google account chooser",
    },
    scanner: {
      databaseSynced: "Database Synced",
      titleQrClaim: "Scan Staff QR to Claim Ticket",
      titlePosOcr: "Scan Park Receipt to Load Tickets",
      subtitleQrClaim:
        "For SQP Express & Roll Glider tickets issued on the Staff portal (/worker).",
      closeAria: "Close ticket scanner dialog",
      tabQrClaim: "Staff QR (Express & Roll Glider)",
      tabPosOcr: "Scan POS Receipt (OCR)",
      stopCamera: "■ Stop QR Camera",
      startCamera: "🎥 Scan QR via Camera",
      uploadQrImage: "📷 Upload QR Image (.png)",
      cameraAimHint: "Point your camera at the QR Code on /worker",
      manualInputLabel: "Or paste claim code / QR URL:",
      manualInputPlaceholder: "SQP-CLAIM-... or ?claim=... URL",
      claimButton: "Claim Ticket",
      activeQrsHeading: (count) =>
        `Active Staff QRs in Database (${count} AVAILABLE)`,
      createInWorker: "+ Create in /worker",
      allQrsClaimedPrefix:
        "All staff QRs have been claimed. Create a new QR on ",
      allQrsClaimedSuffix: ".",
      participantsUnit: "Guests",
      posBreakdown: (pos, adult, child) =>
        `POS #${pos} (${adult} adult · ${child} child)`,
      scanAndClaim: "Scan & Claim",
      ocrStepHeading: "1. Select a Sample SQP Receipt or Capture Photo:",
      openCamera: "Open Camera",
      uploadImage: "Upload Image",
      uploadedReceiptAlt: "Uploaded Receipt",
      uploadedPrefix: "Uploaded:",
      processedResolution: (w, h) => `Processed Resolution: ${w}×${h}px`,
      orderRefLabel: "Order Ref:",
      orderNumberLabel: "Order Number:",
      dateLabel: "Date:",
      totalTaxLabel: "Total Tax",
      scanningReceipt: "Scanning SQP Receipt...",
      scanReceiptCta: "Scan Receipt & Extract Tickets",
      confidenceSuffix: "conf",
      readyBadge: "Ready",
      loadTicketsCta: (count) =>
        `Load ${count} ${count === 1 ? "Ticket" : "Tickets"} into My Tickets`,
      errors: {
        enterQrFirst: "Please enter or scan a ticket QR code first.",
        claimFailed: "Failed to claim ticket QR.",
        dbConnectFailed: "Failed to connect to database server.",
        qrNotReadable:
          "QR Code could not be read from the image. Try uploading a PNG QR from /worker or enter the SQP-CLAIM-... code manually.",
        qrFileReadFailed: "Failed to read QR image file.",
        cameraUnavailable:
          "Live camera is unavailable on non-HTTPS HTTP or this browser. Use a phone camera on /worker or Upload QR Image.",
        cameraDenied:
          "Camera permission denied or blocked by non-HTTPS HTTP. Upload a QR photo or select an active QR below.",
        receiptReadFailed: "Could not read receipt image file.",
      },
      statusNotes: {
        scanningQrImage: "Scanning QR Code image...",
        detectedMethod: (method, code) => `Detected (${method}): ${code}`,
        cameraActive: "Camera active (point at the QR Code on /worker).",
        detectedCamera: (code) => `QR detected from camera: ${code}`,
      },
    },
  },
  id: {
    welcome: {
      title: "Selamat Datang!",
      subtitle: "Masuk ke akunmu untuk mengakses antrean dan tiket.",
      googleButton: "Masuk Dengan Google",
      guestButton: "Masuk sebagai Tamu",
      heroAlt: "Roll Glider, Wall Climbing, dan SQP Express di Scientia Square Park",
      logoAlt: "SQP Park",
      signingInGuest: "Menyiapkan sesi tamu...",
      signingInGoogle: "Masuk dengan Google...",
    },
    onboarding: {
      bubbleTitle: "Punya Tiket?",
      heading: "Yuk Mulai!",
      subtitle: "Hubungkan tiketmu untuk mulai, atau jelajahi taman lebih dulu",
      hasTicketCta: "Ya, saya punya tiket",
      exploreFirstCta: "Jelajahi Dulu",
      alpacaAlt: "Alpaka Scientia Square Park",
      turtleAlt: "Kura-kura Scientia Square Park",
    },
    ticketReady: {
      title: "Hasil Tiket",
      subtitle: "Konfirmasi Pemesanan",
      headline: "Tiketmu siap!",
      summaryFallback: "Tiketmu berhasil disimpan ke akun",
      viewMyTicket: "Lihat Tiket Saya",
      backToHome: "Kembali ke Beranda",
      celebrationAlt: "Pengunjung Scientia Square Park berfoto bersama alpaka",
    },
    home: {
      heroTitle: "Ayo Jelajahi SQP!",
      heroSubtitleLine1: "Temukan keseruan, alam,",
      heroSubtitleLine2: "dan petualangan",
      profileAria: "Buka Profil",
      yourTicketHeading: "Tiket Kamu",
      seeAll: "Lihat Semua",
      scanQrButton: "Scan QR / Struk",
      noTicketsTitle: "Belum ada tiket aktif",
      noTicketsDesc: "Pindai QR atau struk taman untuk menambahkan tiket ke akunmu.",
      viewTicket: "Lihat Tiket",
      exploreHeading: "Jelajahi Wahana",
      viewDetail: "Lihat Detail",
      carouselLabel: "Daftar tiket aktif",
      prevSlide: "Tiket sebelumnya",
      nextSlide: "Tiket berikutnya",
      chooseSlide: "Pilih tiket",
      slideOf: (index, total) => `${index} dari ${total}`,
      goToSlide: (index) => `Buka tiket ${index}`,
      announcedSlide: (index, total) => `Tiket ${index} dari ${total}`,
    },
    statuses: {
      open: "Beroperasi",
      paused: "Dijeda",
      closed: "Tutup Hari Ini",
      pausedShort: "Antrean Dijeda",
      closedShort: "Tutup",
      rainClosedShort: "Hujan · Tutup",
      expired: "Kedaluwarsa",
    },
    detail: {
      backHomeAria: "Kembali ke Beranda",
      minWait: "mnt tunggu",
      inQueue: "dlm antrean",
      description: "Deskripsi",
      readMore: "selengkapnya...",
      showLess: "ringkas",
      smartAlerts: "Notifikasi Cerdas",
      smartAlertsSub: "Beritahu saat waktu tunggu < 20 mnt",
      smartAlertOn: "AKTIF",
      smartAlertOff: "NONAKTIF",
      requirements: "Persyaratan",
      safetyInfo: "Informasi Keselamatan",
      operatingHours: "Jam Operasional",
      price: "Harga",
      claimFreePass: "Klaim Tiket Saya",
      viewMyTicket: "Lihat Tiket Saya",
      claimModalTitle: "Siap untuk Wall Climbing?",
      claimModalQuestion: "Apakah kamu yakin ingin mengklaim sesi Wall Climbing?",
      claimModalHint: "Bersiaplah menantang dirimu dan raih puncak!",
      claimModalConfirm: "Ya, Klaim Sekarang",
      claimModalCancel: "Batal",
    },
    ropesHub: {
      title: "Antrean Kamu",
      intro:
        "Tiketmu berhasil masuk ke antrean. Ketuk aktivitas untuk melihat nomor antrean dan estimasi waktu naik.",
      registeredActivities: "Aktivitas Terdaftar",
      queuesBadge: "3 Antrean",
      tapToView: "Ketuk untuk melihat status antrean",
      courseDoneBadge: "Redeemed",
      finishEarlyCta: "Selesai Bermain Adventure Ropes",
      finishEarlyHint: "Sudah selesai tanpa naik Roll Glider? Tekan tombol di atas untuk memindahkan tiket ke Riwayat.",
      activities: [
        { id: "kiddy-rope", name: "Kiddy Rope", code: "KR" },
        { id: "rope-course", name: "Rope Course", code: "RC" },
        { id: "roll-glider", name: "Roll Glider", code: "RG" },
      ],
    },
    queue: {
      emptyTitle: "Belum Ada Tiket",
      emptyDesc:
        "Pindai QR klaim dari petugas (SQP Express / Roll Glider) atau klaim Wall Climbing untuk menambahkan tiket.",
      scanQrCta: "Scan QR Klaim Tiket",
      backHome: "Kembali ke Beranda",
      backAria: "Kembali",
      includes: "Termasuk",
      yourPosition: "Posisi Kamu",
      estimatedBoarding: "Estimasi Waktu Naik",
      arriveEarly: "Harap tiba 10 menit sebelum naik",
      joinedAt: (time) => `Kamu masuk antrean pukul ${time}`,
      redeemBeforeBoarding: "Tunjukkan tiket ini sebelum naik",
      joinQueue: "Masuk Antrean",
      confirmTicket: "Redeem",
      confirmedBadge: "Redeemed",
      ticketExpired: "Tiket Expired",
      rideClosed: "Wahana Tutup",
      ridePaused: "Antrean Dijeda",
      rideRaining: "Tutup Saat Hujan",
      receiptId: "ID Struk",
      youNode: "KAMU",
      joinModalTitle: "Masuk Antrean?",
      joinModalBody: (attractionName) =>
        `Apakah kamu yakin ingin masuk antrean ${attractionName}?`,
      joinModalNote: "Nomor antrean live akan diberikan setelah kamu masuk antrean.",
      joinModalConfirm: "Ya, Masuk Antrean",
      confirmModalTitle: "Redeem Tiket Ini?",
      confirmModalBody:
        "Apakah kamu yakin ingin me-redeem tiket ini? Riwayat & waktu pemakaian akan tersimpan di Riwayat.",
      confirmModalYes: "Ya, Redeem",
      cancel: "Batal",
      expiredWarning:
        "Tiket ini sudah kedaluwarsa karena melewati jam tutup wahana hari ini.",
      closedWarning: (name) =>
        `${name} berstatus TUTUP hari ini. Pendaftaran antrean baru tidak tersedia.`,
      pausedWarning: (name) =>
        `${name} sedang DIJEDA sementara. Pengunjung yang sudah di antrean tetap dilayani.`,
      rainNoticeTitle: "Peringatan Cuaca & Keamanan",
      rainWarning:
        "Wahana Adventure Ropes tidak beroperasi saat hujan demi keamanan saat bermain.",
    },
    tickets: {
      myTicketsTab: "Tiket Saya",
      myHistoryTab: "Riwayat",
      headingLine1: "DAFTAR",
      headingTickets: "TIKET",
      headingHistory: "RIWAYAT",
      scanQr: "Scan QR / Struk",
      emptyActiveTitle: "Belum ada tiket aktif",
      emptyActiveDesc: "Pindai QR klaim atau jelajahi wahana untuk menambah tiket.",
      emptyHistoryTitle: "Belum ada riwayat tiket",
      emptyHistoryDesc: "Wahana yang sudah di-redeem akan muncul di sini.",
      viewTicket: "Lihat Tiket",
      usedBadge: "Redeemed",
      todayLabel: "Hari Ini",
      wallClaimHomeSummary: "1 Orang",
      wallClaimListSummary: "1 Tiket • 1 Pengunjung",
      wallClaimMembers: "1 Anggota",
      wallClaimValidToday: "berlaku hari ini",
      wallClaimIncludes: [
        "Tiket masuk gratis 1 pemanjat",
        "Sewa harness keselamatan & helm lengkap",
        "Tersimpan di Akun Pengunjung",
      ],
    },
    profile: {
      title: "Profil",
      guestName: "Tamu",
      guestSubtitle: "Mengunjungi Scientia Square Park",
      guestPill: "Sesi Tamu",
      accountPill: "Pengunjung SQP",
      accountDataTitle: "Data Akun",
      accountDataSub: "Lihat & ubah informasi pribadi",
      googleUpgradeTitle: "Masuk Dengan Google",
      googleUpgradeSub: "Simpan & sinkronkan tiket tamumu secara permanen",
      historyTitle: "Riwayat Tiket",
      historySub: "Lihat riwayat wahana yang sudah di-redeem",
      languageTitle: "Bahasa",
      languageSub: "Pilih tampilan English atau Indonesia",
      workerPortalTitle: "Portal Petugas (/worker)",
      workerPortalSub: "Terbitkan & kelola QR tiket wahana",
      logoutTitle: "Keluar Akun",
      logoutGuestTitle: "Akhiri Sesi Tamu",
      logoutSub: "Keluar dari akunmu",
      logoutGuestSub: "Hapus sesi tamu & kembali ke halaman masuk",
      back: "Kembali",
      personalInfoHeading: "Informasi Pribadi",
      editAccountSub: "Perbarui detail kontak akunmu",
      usernameLabel: "Username",
      emailLabel: "Email",
      phoneLabel: "Nomor Telepon",
      editAccountData: "Edit Data Akun",
      changePassword: "Ubah Password",
      saveChanges: "Simpan Perubahan",
      cancel: "Batal",
      emailNotice:
        "Perubahan akan langsung diperbarui pada profil dan tiket aktifmu.",
      currentPasswordLabel: "Password Saat Ini",
      newPasswordLabel: "Password Baru",
      updatePassword: "Simpan Password",
      showPassword: "Lihat",
      hidePassword: "Tutup",
      passwordToggleWarning:
        "Peringatan: tindakan ini akan menampilkan password di layar.",
      logoutModalTitle: "Keluar Akun?",
      logoutModalGuestTitle: "Akhiri Sesi Tamu?",
      logoutModalBody: (username) =>
        `Apakah kamu yakin ingin keluar dari akun ${username}?`,
      logoutModalGuestBody:
        "Kembali ke halaman masuk Scientia Square Park?",
      logoutModalConfirm: "Ya, Keluar",
      savedModalTitle: "Perubahan Tersimpan!",
      savedModalBody: "Informasi akunmu berhasil diperbarui.",
      passwordModalTitle: "Password Diperbarui!",
      passwordModalBody: "Password akunmu berhasil diubah.",
      done: "Selesai",
      securityNote: "Dilindungi oleh keamanan sesi Scientia Square Park.",
      validationUsername: "Username minimal 3 karakter.",
      validationEmail: "Masukkan alamat email yang valid.",
      validationPassword: "Password minimal 8 karakter.",
    },
    nav: {
      home: "Beranda",
      tickets: "Tiket",
      profile: "Profil",
      primaryAria: "Navigasi Utama Pengunjung",
      workerQrPill: "QR Petugas",
    },
    notifications: {
      regionAria: "Notifikasi",
      dismissAria: "Tutup notifikasi",
    },
    errors: {
      joinQueueFailed: "Gagal masuk antrean virtual.",
      dbConnectFailed: "Gagal terhubung ke server database.",
      guestSessionFailed: "Gagal memulai sesi tamu.",
      serverConnectFailed: "Tidak dapat terhubung ke server.",
      googleSignInFailed: "Masuk dengan Google gagal.",
      profileUpdateFailed: "Gagal memperbarui profil",
      passwordUpdateFailed: "Gagal memperbarui password",
      passwordDbUpdateFailed: "Gagal memperbarui password di database.",
    },
    googleChooser: {
      title: "Pilih akun",
      subtitlePrefix: "untuk melanjutkan ke",
      subtitlePark: "Scientia Square Park Queue",
      previewTag: "Masuk Dengan Google",
      continueGuest: "Lanjut sebagai Tamu",
      closeAria: "Tutup pemilih akun Google",
    },
    scanner: {
      databaseSynced: "Database Tersinkron",
      titleQrClaim: "Scan QR Petugas untuk Klaim Tiket",
      titlePosOcr: "Pindai Struk Taman untuk Muat Tiket",
      subtitleQrClaim:
        "Khusus tiket SQP Express & Roll Glider yang diterbitkan di halaman Petugas (/worker).",
      closeAria: "Tutup dialog scan tiket",
      tabQrClaim: "QR Petugas (Express & Roll Glider)",
      tabPosOcr: "Scan Struk POS (OCR)",
      stopCamera: "■ Tutup Kamera QR",
      startCamera: "🎥 Scan QR via Kamera",
      uploadQrImage: "📷 Upload Gambar QR (.png)",
      cameraAimHint: "Arahkan kamera ke QR Code pada halaman /worker",
      manualInputLabel: "Atau tempel kode / URL QR klaim:",
      manualInputPlaceholder: "SQP-CLAIM-... atau URL ?claim=...",
      claimButton: "Klaim Tiket",
      activeQrsHeading: (count) =>
        `QR Petugas Aktif di Database (${count} TERSEDIA)`,
      createInWorker: "+ Buat di /worker",
      allQrsClaimedPrefix:
        "Semua QR petugas sudah diklaim. Buat QR baru di halaman ",
      allQrsClaimedSuffix: ".",
      participantsUnit: "Orang",
      posBreakdown: (pos, adult, child) =>
        `POS #${pos} (${adult} dewasa · ${child} anak)`,
      scanAndClaim: "Scan & Klaim",
      ocrStepHeading: "1. Pilih Contoh Struk SQP atau Ambil Foto:",
      openCamera: "Buka Kamera",
      uploadImage: "Unggah Gambar",
      uploadedReceiptAlt: "Struk yang Diunggah",
      uploadedPrefix: "Diunggah:",
      processedResolution: (w, h) => `Resolusi Diproses: ${w}×${h}px`,
      orderRefLabel: "Ref Pesanan:",
      orderNumberLabel: "Nomor Pesanan:",
      dateLabel: "Tanggal:",
      totalTaxLabel: "Total Pajak",
      scanningReceipt: "Memindai Struk SQP...",
      scanReceiptCta: "Pindai Struk & Ekstrak Tiket",
      confidenceSuffix: "akurasi",
      readyBadge: "Siap",
      loadTicketsCta: (count) => `Muat ${count} Tiket ke Tiket Saya`,
      errors: {
        enterQrFirst: "Masukkan atau pindai kode QR tiket terlebih dahulu.",
        claimFailed: "Gagal mengklaim QR tiket.",
        dbConnectFailed: "Gagal terhubung ke server database.",
        qrNotReadable:
          "QR Code tidak terbaca pada gambar. Coba upload PNG QR dari halaman /worker atau masukkan kode SQP-CLAIM-... secara manual.",
        qrFileReadFailed: "Gagal membaca file gambar QR.",
        cameraUnavailable:
          "Kamera live tidak tersedia di HTTP non-HTTPS atau browser ini. Gunakan kamera HP ke QR di /worker atau Upload Gambar QR.",
        cameraDenied:
          "Izin kamera ditolak atau HTTP non-HTTPS memblokir kamera. Upload Foto QR atau pilih QR aktif di bawah.",
        receiptReadFailed: "Gagal membaca file gambar struk.",
      },
      statusNotes: {
        scanningQrImage: "Memindai gambar QR Code...",
        detectedMethod: (method, code) => `Terdeteksi (${method}): ${code}`,
        cameraActive: "Kamera aktif (arahkan ke QR Code pada /worker).",
        detectedCamera: (code) => `QR terdeteksi dari kamera: ${code}`,
      },
    },
  },
};
