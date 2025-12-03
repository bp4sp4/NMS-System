"use client";

import Link from "next/link";
import { useState } from "react";
import styles from "./page.module.css";

// 섹션 데이터 타입
export interface ServiceSection {
  id: string;
  title: string;
  services: Array<{
    id: string;
    title: string;
    description: string;
    category: string;
    duration?: string; // 소요시간
  }>;
}

interface ServiceCatalogProps {
  sections: ServiceSection[];
}

export default function ServiceCatalog({ sections }: ServiceCatalogProps) {
  const [selectedMainSection, setSelectedMainSection] = useState<string>(
    sections[0]?.id || ""
  );

  // 섹션별 배경색 설정
  const getSectionBgColor = (sectionId: string) => {
    if (
      sectionId.includes("section1") ||
      sectionId.includes("practical-section1") ||
      sectionId.includes("education-section1") ||
      sectionId.includes("marketing-section1")
    ) {
      return { backgroundColor: "rgba(135, 206, 250, 0.3)" }; // skyblue 형광펜 느낌
    } else if (
      sectionId.includes("section2") ||
      sectionId.includes("practical-section2") ||
      sectionId.includes("education-section2") ||
      sectionId.includes("marketing-section2")
    ) {
      return { backgroundColor: "rgba(255, 182, 193, 0.3)" }; // 분홍색 형광펜 느낌
    } else if (
      sectionId.includes("section3") ||
      sectionId.includes("practical-section3") ||
      sectionId.includes("education-section3") ||
      sectionId.includes("marketing-section3")
    ) {
      return { backgroundColor: "rgba(255, 255, 0, 0.3)" }; // 노란색 형광펜 느낌
    }
    return {};
  };

  // 제목에서 특정 텍스트만 배경색 적용
  const renderTitleWithHighlight = (title: string, sectionId: string) => {
    const parts = title.split("<br/>");
    const bgColor = getSectionBgColor(sectionId);

    if (
      sectionId.includes("section1") ||
      sectionId.includes("practical-section1") ||
      sectionId.includes("education-section1") ||
      sectionId.includes("marketing-section1")
    ) {
      // "신입 에듀바이저"만 배경색
      return parts.map((part, index) => {
        if (part.includes("신입 에듀바이저")) {
          const beforeText = part.substring(0, part.indexOf("신입 에듀바이저"));
          const highlightText = "신입 에듀바이저";
          const afterText = part.substring(
            part.indexOf("신입 에듀바이저") + highlightText.length
          );
          return (
            <span key={index}>
              {beforeText}
              <span style={bgColor}>{highlightText}</span>
              {afterText}
              {index < parts.length - 1 && <br />}
            </span>
          );
        }
        return (
          <span key={index}>
            {part}
            {index < parts.length - 1 && <br />}
          </span>
        );
      });
    } else if (
      sectionId.includes("section2") ||
      sectionId.includes("practical-section2") ||
      sectionId.includes("education-section2") ||
      sectionId.includes("marketing-section2")
    ) {
      // "경력 에듀바이저"만 배경색
      return parts.map((part, index) => {
        if (part.includes("경력 에듀바이저")) {
          const beforeText = part.substring(0, part.indexOf("경력 에듀바이저"));
          const highlightText = "경력 에듀바이저";
          const afterText = part.substring(
            part.indexOf("경력 에듀바이저") + highlightText.length
          );
          return (
            <span key={index}>
              {beforeText}
              <span style={bgColor}>{highlightText}</span>
              {afterText}
              {index < parts.length - 1 && <br />}
            </span>
          );
        }
        return (
          <span key={index}>
            {part}
            {index < parts.length - 1 && <br />}
          </span>
        );
      });
    } else if (
      sectionId.includes("section3") ||
      sectionId.includes("practical-section3") ||
      sectionId.includes("education-section3") ||
      sectionId.includes("marketing-section3")
    ) {
      // "팀관리자"만 배경색
      return parts.map((part, index) => {
        if (part.includes("팀관리자")) {
          const beforeText = part.substring(0, part.indexOf("팀관리자"));
          const highlightText = "팀관리자";
          const afterText = part.substring(
            part.indexOf("팀관리자") + highlightText.length
          );
          return (
            <span key={index}>
              {beforeText}
              <span style={bgColor}>{highlightText}</span>
              {afterText}
              {index < parts.length - 1 && <br />}
            </span>
          );
        }
        return (
          <span key={index}>
            {part}
            {index < parts.length - 1 && <br />}
          </span>
        );
      });
    }

    // 기본 렌더링
    return parts.map((part, index, array) => (
      <span key={index}>
        {part}
        {index < array.length - 1 && <br />}
      </span>
    ));
  };

  return (
    <div className={styles.servicesSection}>
      <div className={styles.servicesContainer}>
        {sections.map((section) => {
          // 각 섹션마다 서비스 4개만 가져오기
          const displayServices = section.services.slice(0, 4);

          return (
            <div key={section.id} className={styles.sectionRow}>
              {/* 왼쪽: 섹션 제목 */}
              <div className={styles.sectionLeft}>
                <h2
                  className={`${styles.sectionTitle} ${
                    selectedMainSection === section.id
                      ? styles.sectionTitleActive
                      : ""
                  }`}
                  onClick={() => setSelectedMainSection(section.id)}
                >
                  {renderTitleWithHighlight(section.title, section.id)}
                </h2>
              </div>

              {/* 오른쪽: 서비스 4개만 표시 */}
              <ul className={styles.servicesRight}>
                {displayServices.map((service, serviceIndex) => (
                  <li key={`${section.id}-${service.id}-${serviceIndex}`} className={styles.serviceListItem}>
                    <Link
                      href={`/work-cooperation/${service.id}`}
                      className={styles.serviceCard}
                    >
                      <div className={styles.serviceImageWrapper}>
                        <img
                          src={
                            service.id === "design-landing-page"
                              ? "/images/landingsample.png"
                              : service.id === "design-pr-landing-page"
                              ? "/images/pr_page.png"
                              : service.id === "practical-seo-blog"
                              ? "/images/naverblog.png"
                              : service.id === "practical-recruitment-landing"
                              ? "/images/recruit.png"
                              : "/images/edu.png"
                          }
                          alt={service.title}
                          className={styles.serviceImage}
                        />
                      </div>
                      <div className={styles.serviceTextContent}>
                        <div className={styles.serviceTitleRow}>
                          <h3 className={styles.serviceTitle}>
                            {service.title}
                          </h3>
                          {service.duration && (
                            <span className={styles.durationBadge}>
                              {service.duration}
                            </span>
                          )}
                        </div>
                        <p className={styles.serviceDescription}>
                          {service.description}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

